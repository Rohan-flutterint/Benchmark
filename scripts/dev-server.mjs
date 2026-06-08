import http from "node:http";
import path from "node:path";
import { promises as fs } from "node:fs";
import { fileURLToPath } from "node:url";
import { getToolchainStatuses, runBenchmarks } from "./benchmark-runner.mjs";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const port = 8000;

const mimeTypes = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".csv": "text/csv; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".svg": "image/svg+xml",
};

const generationState = {
  running: false,
  lastStartedAt: null,
  lastCompletedAt: null,
  lastError: null,
  progress: [],
  summary: createGenerationSummary(),
};

let generationPromise = null;

function readJsonBody(request) {
  return new Promise((resolve, reject) => {
    let raw = "";

    request.on("data", (chunk) => {
      raw += chunk;
    });

    request.on("end", () => {
      if (!raw.trim()) {
        resolve({});
        return;
      }

      try {
        resolve(JSON.parse(raw));
      } catch (error) {
        reject(error);
      }
    });

    request.on("error", reject);
  });
}

function createGenerationSummary() {
  return {
    installedLanguageCount: 0,
    targetLanguageCount: 0,
    totalBenchmarkCount: 0,
    completedBenchmarkCount: 0,
    skippedBenchmarkCount: 0,
    currentBenchmarkId: null,
    currentBenchmarkLabel: null,
    totalLanguageJobs: 0,
    completedLanguageJobs: 0,
    failedLanguageJobs: 0,
    runningLanguageCount: 0,
    runningLanguages: [],
    concurrency: 0,
    recentEvents: [],
  };
}

function pushRecentEvent(summary, event) {
  const detail = (() => {
    if (event.type === "suite-start") {
      return `Starting ${event.totalBenchmarkCount} benchmarks across ${event.installedLanguageCount} languages.`;
    }

    if (event.type === "benchmark-start") {
      return `${event.benchmarkLabel} started for ${event.runnableLanguageCount} languages.`;
    }

    if (event.type === "benchmark-complete") {
      return `${event.benchmarkLabel} finished.`;
    }

    if (event.type === "benchmark-skipped") {
      return `${event.benchmarkLabel} skipped.`;
    }

    if (event.type === "language-start") {
      return `${event.languageName} started ${event.benchmarkLabel}.`;
    }

    if (event.type === "language-complete") {
      return `${event.languageName} finished ${event.benchmarkLabel} in ${event.meanMs.toFixed(2)} ms.`;
    }

    if (event.type === "language-error") {
      return `${event.languageName} failed on ${event.benchmarkLabel}.`;
    }

    if (event.type === "suite-complete") {
      return "Dataset regeneration finished.";
    }

    if (event.type === "suite-error") {
      return `Generation failed: ${event.error}`;
    }

    return event.type;
  })();

  summary.recentEvents.push({
    type: event.type,
    at: event.at,
    detail,
  });
  summary.recentEvents = summary.recentEvents.slice(-8);
}

function removeRunningLanguage(summary, languageId, benchmarkId) {
  summary.runningLanguages = summary.runningLanguages.filter(
    (item) => !(item.languageId === languageId && item.benchmarkId === benchmarkId),
  );
  summary.runningLanguageCount = summary.runningLanguages.length;
}

function recordGenerationEvent(event) {
  generationState.progress.push(event);
  generationState.progress = generationState.progress.slice(-40);

  const summary = generationState.summary;

  if (event.type === "suite-start") {
    summary.installedLanguageCount = event.installedLanguageCount;
    summary.targetLanguageCount = event.targetLanguageCount;
    summary.totalBenchmarkCount = event.totalBenchmarkCount;
    summary.concurrency = event.concurrency;
  } else if (event.type === "benchmark-start") {
    summary.currentBenchmarkId = event.benchmarkId;
    summary.currentBenchmarkLabel = event.benchmarkLabel;
    summary.totalLanguageJobs += event.runnableLanguageCount;
  } else if (event.type === "benchmark-complete") {
    summary.completedBenchmarkCount += 1;
  } else if (event.type === "benchmark-skipped") {
    summary.skippedBenchmarkCount += 1;
  } else if (event.type === "language-start") {
    summary.runningLanguages.push({
      languageId: event.languageId,
      languageName: event.languageName,
      benchmarkId: event.benchmarkId,
      benchmarkLabel: event.benchmarkLabel,
    });
    summary.runningLanguageCount = summary.runningLanguages.length;
  } else if (event.type === "language-complete") {
    summary.completedLanguageJobs += 1;
    removeRunningLanguage(summary, event.languageId, event.benchmarkId);
  } else if (event.type === "language-error") {
    summary.failedLanguageJobs += 1;
    removeRunningLanguage(summary, event.languageId, event.benchmarkId);
  } else if (event.type === "suite-complete" || event.type === "suite-error") {
    summary.currentBenchmarkId = null;
    summary.currentBenchmarkLabel = null;
    summary.runningLanguages = [];
    summary.runningLanguageCount = 0;
  }

  pushRecentEvent(summary, event);
}

function writeJson(response, statusCode, payload) {
  response.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  response.end(`${JSON.stringify(payload, null, 2)}\n`);
}

async function readDatasetSummary() {
  try {
    const jsonPath = path.join(rootDir, "data", "benchmark-results.json");
    const raw = await fs.readFile(jsonPath, "utf8");
    const data = JSON.parse(raw);
    return {
      exists: true,
      generatedAt: data.generatedAt,
      benchmarkCount: data.benchmarks.length,
      resultCount: data.results.length,
      measuredLanguages: data.environment.availableLanguages,
      machine: data.environment.cpus,
    };
  } catch {
    return { exists: false };
  }
}

async function collectStatus() {
  const [dataset, toolchains] = await Promise.all([
    readDatasetSummary(),
    getToolchainStatuses(),
  ]);

  return {
    dataset,
    generation: {
      running: generationState.running,
      lastStartedAt: generationState.lastStartedAt,
      lastCompletedAt: generationState.lastCompletedAt,
      lastError: generationState.lastError,
      progress: generationState.progress,
      summary: generationState.summary,
    },
    toolchains,
  };
}

function startGenerationJob(options = {}) {
  generationState.running = true;
  generationState.lastStartedAt = new Date().toISOString();
  generationState.lastError = null;
  generationState.progress = [];
  generationState.summary = createGenerationSummary();

  generationPromise = runBenchmarks({
    benchmarkIds: options.benchmarkIds,
    onProgress(event) {
      recordGenerationEvent({
        ...event,
        at: new Date().toISOString(),
      });
    },
  })
    .then((dataset) => {
      generationState.lastCompletedAt = new Date().toISOString();
      recordGenerationEvent({
        type: "suite-complete",
        generatedAt: dataset.generatedAt,
        at: new Date().toISOString(),
      });
    })
    .catch((error) => {
      generationState.lastError = error instanceof Error ? error.message : String(error);
      recordGenerationEvent({
        type: "suite-error",
        error: generationState.lastError,
        at: new Date().toISOString(),
      });
      console.error(error);
    })
    .finally(() => {
      generationState.running = false;
      generationPromise = null;
    });
}

async function serveStatic(requestPath, response) {
  const normalized = requestPath === "/" ? "/index.html" : requestPath;
  const filePath = path.resolve(rootDir, `.${normalized}`);

  if (!filePath.startsWith(rootDir)) {
    response.writeHead(403);
    response.end("Forbidden");
    return;
  }

  try {
    const stat = await fs.stat(filePath);
    if (stat.isDirectory()) {
      response.writeHead(404);
      response.end("Not found");
      return;
    }

    const ext = path.extname(filePath);
    const mimeType = mimeTypes[ext] ?? "application/octet-stream";
    const content = await fs.readFile(filePath);
    response.writeHead(200, {
      "Content-Type": mimeType,
      "Cache-Control": "no-store",
    });
    response.end(content);
  } catch {
    response.writeHead(404);
    response.end("Not found");
  }
}

const server = http.createServer(async (request, response) => {
  if (!request.url) {
    response.writeHead(400);
    response.end("Bad request");
    return;
  }

  const url = new URL(request.url, `http://${request.headers.host}`);

  if (request.method === "GET" && url.pathname === "/api/status") {
    writeJson(response, 200, await collectStatus());
    return;
  }

  if (request.method === "POST" && url.pathname === "/api/generate") {
    if (generationState.running) {
      writeJson(response, 409, {
        ok: false,
        message: "Benchmark generation is already running.",
      });
      return;
    }

    let payload = {};
    try {
      payload = await readJsonBody(request);
    } catch {
      writeJson(response, 400, {
        ok: false,
        message: "Invalid JSON body.",
      });
      return;
    }

    startGenerationJob({
      benchmarkIds: Array.isArray(payload.benchmarkIds) ? payload.benchmarkIds : undefined,
    });
    writeJson(response, 202, {
      ok: true,
      startedAt: generationState.lastStartedAt,
      message: "Benchmark generation started.",
    });
    return;
  }

  if (request.method === "GET") {
    await serveStatic(url.pathname, response);
    return;
  }

  response.writeHead(405);
  response.end("Method not allowed");
});

server.listen(port, () => {
  console.log(`Benchmark UI server running at http://127.0.0.1:${port}`);
});
