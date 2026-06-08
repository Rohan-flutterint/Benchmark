const colorMap = {
  c: "#6fa8ff",
  cpp: "#9bb2ff",
  objc: "#7ca8ff",
  go: "#63c7f5",
  java: "#f2a247",
  kotlin: "#a871ff",
  swift: "#ff8e52",
  node: "#8fe06d",
  python: "#f3d34a",
  ruby: "#f25f4c",
  perl: "#ef88d2",
  php: "#8a8ff0",
  lua: "#6ec7b8",
  rust: "#c48a5a",
  csharp: "#7fd66f",
  julia: "#c97bff",
  r: "#5aa4ff",
  fortran: "#5d72ff",
  scala: "#ff6d64",
  zig: "#ffbf4d",
};

const badgeMap = {
  c: "C",
  cpp: "C++",
  objc: "Obj",
  go: "Go",
  java: "Jv",
  kotlin: "Kt",
  swift: "Sw",
  node: "JS",
  python: "Py",
  ruby: "Rb",
  perl: "Pl",
  php: "Ph",
  lua: "Lu",
  rust: "Rs",
  csharp: "C#",
  julia: "Jl",
  r: "R",
  fortran: "F",
  scala: "Sc",
  zig: "Zg",
};

const leaderboardRows = document.getElementById("leaderboardRows");
const benchmarkPicker = document.getElementById("benchmarkPicker");
const benchmarkFocus = document.getElementById("benchmarkFocus");
const datasetSummary = document.getElementById("datasetSummary");
const datasetModeHint = document.getElementById("datasetModeHint");
const datasetSourcePicker = document.getElementById("datasetSourcePicker");
const generationScopePicker = document.getElementById("generationScopePicker");
const metricModeHint = document.getElementById("metricModeHint");
const raceMetricPicker = document.getElementById("raceMetricPicker");
const languageFilterHint = document.getElementById("languageFilterHint");
const languageFilterPicker = document.getElementById("languageFilterPicker");
const ioHint = document.getElementById("ioHint");
const downloadJsonButton = document.getElementById("downloadJsonButton");
const downloadCsvButton = document.getElementById("downloadCsvButton");
const importJsonButton = document.getElementById("importJsonButton");
const importJsonInput = document.getElementById("importJsonInput");
const toolchainSummary = document.getElementById("toolchainSummary");
const leaderboardHint = document.getElementById("leaderboardHint");
const canvasNote = document.getElementById("canvasNote");
const generationHeadline = document.getElementById("generationHeadline");
const suiteProgressText = document.getElementById("suiteProgressText");
const suiteProgressBar = document.getElementById("suiteProgressBar");
const languageProgressText = document.getElementById("languageProgressText");
const languageProgressBar = document.getElementById("languageProgressBar");
const currentBenchmarkText = document.getElementById("currentBenchmarkText");
const currentLanguageText = document.getElementById("currentLanguageText");
const runnerStatsText = document.getElementById("runnerStatsText");
const generationTimingText = document.getElementById("generationTimingText");
const progressEvents = document.getElementById("progressEvents");
const progressEventCount = document.getElementById("progressEventCount");
const canvas = document.getElementById("raceCanvas");
const ctx = canvas.getContext("2d");
const generateButton = document.getElementById("generateButton");
const pauseButton = document.getElementById("pauseButton");
const restartButton = document.getElementById("restartButton");
const depthButton = document.getElementById("depthButton");
const statusText = document.getElementById("statusText");
const trackStartLabel = document.getElementById("trackStartLabel");
const trackFinishLabel = document.getElementById("trackFinishLabel");

const depthPresets = [1, 1.45, 1.9];
const halfTripMs = 6500;
const generationPollIntervalMs = 1500;
const importedDatasetStorageKey = "benchmark-race-imported-dataset";
const datasetSources = [
  {
    id: "latest",
    label: "Latest Local Run",
    description: "Reads the newest dataset generated on this machine.",
    path: "./data/benchmark-results.json",
  },
  {
    id: "sample",
    label: "Sample Snapshot",
    description: "Uses a built-in full-suite snapshot for quick browsing.",
    path: "./data/sample-benchmark-results.json",
  },
  {
    id: "imported",
    label: "Imported File",
    description: "Uses a JSON dataset loaded from disk in this browser session.",
    path: null,
  },
];
const generationScopes = [
  {
    id: "full",
    label: "Full Suite",
    description: "Runs all available benchmarks for the installed top-20 set.",
  },
  {
    id: "selected",
    label: "Selected Benchmark",
    description: "Runs only the currently selected benchmark for faster iteration.",
  },
];
const raceMetrics = [
  {
    id: "runtime",
    label: "Mean Runtime",
    shortLabel: "runtime",
    description: "Rank by measured execution time inside the program.",
    chipLabel: "run",
    finishLabel: "runtime wall",
    metricValue(result) {
      return result.meanMs;
    },
    formatValue(result) {
      return formatMs(result.meanMs);
    },
    defaultStatus: "Running mean runtime race with depth pulse enabled",
    hint:
      "Ranking languages by mean runtime for the selected benchmark.",
  },
  {
    id: "compile",
    label: "Compile Time",
    shortLabel: "compile",
    description: "Rank by compile cost. Interpreted languages count as no compile step.",
    chipLabel: "compile",
    finishLabel: "compile wall",
    metricValue(result) {
      return result.compileMs ?? 0;
    },
    formatValue(result) {
      return result.compileMs !== null ? formatMs(result.compileMs) : "no compile";
    },
    defaultStatus: "Running compile-time race with depth pulse enabled",
    hint:
      "Ranking languages by compile time. Interpreted languages are treated as having no compile step.",
  },
  {
    id: "total",
    label: "Total Time",
    shortLabel: "total",
    description: "Rank by compile plus mean execution time for a full turnaround view.",
    chipLabel: "total",
    finishLabel: "total-cost wall",
    metricValue(result) {
      return result.meanMs + (result.compileMs ?? 0);
    },
    formatValue(result) {
      return formatMs(result.meanMs + (result.compileMs ?? 0));
    },
    defaultStatus: "Running total-time race with depth pulse enabled",
    hint:
      "Ranking languages by total turnaround: compile time plus mean execution time.",
  },
  {
    id: "normalized",
    label: "Normalized Speed",
    shortLabel: "score",
    description: "Rank by a 0-100 pace score derived from mean runtime for a more legible race.",
    chipLabel: "score",
    finishLabel: "speed-score wall",
    metricValue(result) {
      return result.meanMs;
    },
    formatValue(result) {
      return `${result.visualScore.toFixed(1)} / 100`;
    },
    defaultStatus: "Running normalized-speed race with depth pulse enabled",
    hint:
      "Ranking languages by a normalized speed score derived from runtime so close performers stay readable.",
  },
];
const languageFilters = [
  {
    id: "all",
    label: "All",
    description: "Show every measured language in the current dataset.",
    matches() {
      return true;
    },
    hint: "Showing all measured languages for the selected benchmark.",
  },
  {
    id: "compiled",
    label: "Compiled",
    description: "Show ahead-of-time compiled and native toolchain entries only.",
    matches(result) {
      return result.kind === "compiled";
    },
    hint: "Showing compiled languages only.",
  },
  {
    id: "interpreted",
    label: "Interpreted",
    description: "Show interpreted and runtime-driven entries only.",
    matches(result) {
      return result.kind === "interpreted";
    },
    hint: "Showing interpreted languages only.",
  },
  {
    id: "jvm",
    label: "JVM",
    description: "Focus on Java, Kotlin, and Scala.",
    matches(result) {
      return ["java", "kotlin", "scala"].includes(result.languageId);
    },
    hint: "Showing JVM languages only.",
  },
  {
    id: "systems",
    label: "Systems",
    description: "Focus on native and systems-oriented languages.",
    matches(result) {
      return ["c", "cpp", "objc", "swift", "go", "rust", "fortran", "zig"].includes(
        result.languageId,
      );
    },
    hint: "Showing systems-oriented languages only.",
  },
  {
    id: "scripting",
    label: "Scripting",
    description: "Focus on scripting and dynamic workflow languages.",
    matches(result) {
      return ["node", "python", "ruby", "perl", "php", "lua", "julia", "r"].includes(
        result.languageId,
      );
    },
    hint: "Showing scripting and dynamic languages only.",
  },
];

const state = {
  animationStart: performance.now(),
  pauseStartedAt: null,
  pausedDuration: 0,
  paused: false,
  depthPresetIndex: 0,
  dataset: null,
  datasetCache: {
    latest: null,
    sample: null,
    imported: null,
  },
  datasetSourceMode: "latest",
  generationScopeMode: "full",
  raceMetricMode: "runtime",
  languageFilterMode: "all",
  importedDatasetMeta: null,
  selectedBenchmarkId: null,
  currentBenchmark: null,
  currentRacers: [],
  serverStatus: null,
  generationPollPromise: null,
};

function formatMs(value) {
  return `${value.toFixed(2)} ms`;
}

function formatShortTime(isoString) {
  if (!isoString) {
    return "not yet";
  }

  return new Date(isoString).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

function formatDateSlug(isoString) {
  if (!isoString) {
    return "dataset";
  }

  return isoString.replace(/[:.]/g, "-");
}

function slugify(value) {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

function toCsvCell(value) {
  const text = value === null || value === undefined ? "" : String(value);
  if (/[",\n]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

function buildDatasetCsv(dataset) {
  const header = [
    "benchmark_id",
    "benchmark_label",
    "language_id",
    "language_name",
    "kind",
    "version",
    "compile_ms",
    "mean_ms",
    "min_ms",
    "max_ms",
    "stddev_ms",
    "checksum",
    "run_1_ms",
    "run_2_ms",
    "run_3_ms",
    "run_4_ms",
    "compile_command",
    "run_command",
  ];

  const rows = dataset.results.map((result) => [
    result.benchmarkId,
    result.benchmarkLabel,
    result.languageId,
    result.languageName,
    result.kind,
    result.version,
    result.compileMs,
    result.meanMs,
    result.minMs,
    result.maxMs,
    result.stddevMs,
    result.checksum,
    result.runsMs?.[0] ?? "",
    result.runsMs?.[1] ?? "",
    result.runsMs?.[2] ?? "",
    result.runsMs?.[3] ?? "",
    result.compileCommand ?? "",
    result.runCommand ?? "",
  ]);

  return [header, ...rows].map((row) => row.map(toCsvCell).join(",")).join("\n");
}

function triggerDownload(filename, content, contentType) {
  const blob = new Blob([content], { type: contentType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

function validateImportedDataset(dataset) {
  if (!dataset || typeof dataset !== "object") {
    throw new Error("Imported file is not a valid benchmark dataset.");
  }

  if (!Array.isArray(dataset.benchmarks) || !Array.isArray(dataset.results)) {
    throw new Error("Imported dataset must include benchmarks and results arrays.");
  }

  if (!dataset.environment || !dataset.generatedAt) {
    throw new Error("Imported dataset is missing environment or generatedAt metadata.");
  }

  const benchmarkIds = new Set();
  for (const benchmark of dataset.benchmarks) {
    if (!benchmark?.id || !benchmark?.label) {
      throw new Error("Each imported benchmark must include an id and label.");
    }
    benchmarkIds.add(benchmark.id);
  }

  for (const result of dataset.results) {
    if (!result?.benchmarkId || !result?.languageId) {
      throw new Error("Each imported result must include benchmarkId and languageId.");
    }
    if (typeof result.meanMs !== "number") {
      throw new Error("Each imported result must include a numeric meanMs value.");
    }
    if (!benchmarkIds.has(result.benchmarkId)) {
      throw new Error(`Imported result references unknown benchmarkId: ${result.benchmarkId}`);
    }
  }

  if (!Array.isArray(dataset.environment.availableLanguages)) {
    throw new Error("Imported dataset must include environment.availableLanguages.");
  }
}

function canUseLocalStorage() {
  try {
    return typeof window !== "undefined" && Boolean(window.localStorage);
  } catch {
    return false;
  }
}

function persistImportedDataset() {
  if (!canUseLocalStorage() || !state.datasetCache.imported) {
    return;
  }

  window.localStorage.setItem(
    importedDatasetStorageKey,
    JSON.stringify({
      dataset: state.datasetCache.imported,
      meta: state.importedDatasetMeta,
    }),
  );
}

function restoreImportedDatasetFromStorage() {
  if (!canUseLocalStorage()) {
    return;
  }

  const raw = window.localStorage.getItem(importedDatasetStorageKey);
  if (!raw) {
    return;
  }

  try {
    const parsed = JSON.parse(raw);
    validateImportedDataset(parsed.dataset);
    state.datasetCache.imported = parsed.dataset;
    state.importedDatasetMeta = parsed.meta ?? {
      name: "Restored imported dataset",
      importedAt: new Date().toISOString(),
    };
  } catch (error) {
    console.error(error);
    window.localStorage.removeItem(importedDatasetStorageKey);
  }
}

function clampPercent(value, total) {
  if (!total) {
    return 0;
  }

  return Math.max(0, Math.min(100, (value / total) * 100));
}

function getRaceMetric() {
  return raceMetrics.find((metric) => metric.id === state.raceMetricMode) ?? raceMetrics[0];
}

function getMetricComparableValue(result, metric = getRaceMetric()) {
  return metric.metricValue(result);
}

function getMetricSafeValue(result, metric = getRaceMetric()) {
  return Math.max(0.0001, getMetricComparableValue(result, metric));
}

function getDefaultRaceStatusText() {
  return getRaceMetric().defaultStatus;
}

function getLanguageFilter() {
  return (
    languageFilters.find((filter) => filter.id === state.languageFilterMode) ??
    languageFilters[0]
  );
}

function getElapsed(now) {
  if (state.paused && state.pauseStartedAt !== null) {
    return state.pauseStartedAt - state.animationStart - state.pausedDuration;
  }

  return now - state.animationStart - state.pausedDuration;
}

function getDepthMultiplier() {
  return depthPresets[state.depthPresetIndex];
}

function resetAnimation({ unpause = false } = {}) {
  state.animationStart = performance.now();
  state.pausedDuration = 0;
  state.pauseStartedAt = null;

  if (unpause && state.paused) {
    state.paused = false;
    pauseButton.textContent = "Pause";
    requestAnimationFrame(render);
  }
}

function resizeCanvas() {
  const dpr = window.devicePixelRatio || 1;
  const rect = canvas.getBoundingClientRect();
  const width = Math.max(280, Math.floor(rect.width));
  const laneHeight = width < 480 ? 36 : width < 800 ? 42 : 46;
  const height = 92 + laneHeight * Math.max(1, state.currentRacers.length || 8);

  canvas.width = Math.floor(width * dpr);
  canvas.height = Math.floor(height * dpr);
  canvas.style.height = `${height}px`;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

function drawEmptyTrackState(width, height) {
  ctx.fillStyle = "rgba(17, 20, 28, 0.07)";
  drawRoundedRect(24, 38, width - 48, height - 78, 18);
  ctx.fill();

  ctx.fillStyle = "#293243";
  ctx.font = '600 18px "Space Grotesk"';
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("No racers in this filtered view", width / 2, height / 2 - 10);

  ctx.fillStyle = "#63708a";
  ctx.font = '13px "IBM Plex Mono"';
  ctx.fillText("Try switching the language filter or importing a fuller dataset.", width / 2, height / 2 + 18);
}

function drawRoundedRect(x, y, width, height, radius) {
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + width, y, x + width, y + height, radius);
  ctx.arcTo(x + width, y + height, x, y + height, radius);
  ctx.arcTo(x, y + height, x, y, radius);
  ctx.arcTo(x, y, x + width, y, radius);
  ctx.closePath();
}

function getPingPongProgress(distanceUnits) {
  const loopDistance = distanceUnits % 2;
  return loopDistance <= 1 ? loopDistance : 2 - loopDistance;
}

function getTravelDirection(distanceUnits) {
  return distanceUnits % 2 <= 1 ? 1 : -1;
}

function getRacerMotion(racer, elapsed, laneY, trackLeft, trackWidth, depthMultiplier) {
  const clampedElapsed = Math.max(0, elapsed);
  const distanceUnits = (clampedElapsed / halfTripMs) * racer.speed;
  const progress = getPingPongProgress(distanceUnits);
  const direction = getTravelDirection(distanceUnits);
  const depthWave =
    Math.sin(clampedElapsed * 0.00115 * racer.depthSpeed + racer.depthPhase) *
    depthMultiplier;
  const depth = Math.max(-1, Math.min(1, depthWave / 1.9));
  const bob = Math.sin(clampedElapsed * 0.0019 + racer.bobPhase) * 3;
  const x = trackLeft + progress * trackWidth;
  const y = laneY - depth * 8 + bob;
  const radius = 12 + ((depth + 1) / 2) * 7;

  return { progress, direction, depth, x, y, radius };
}

function drawBackground(width, height, trackLeft, trackRight, top, laneHeight) {
  const gradient = ctx.createLinearGradient(0, 0, 0, height);
  gradient.addColorStop(0, "#fffdf8");
  gradient.addColorStop(1, "#f4f0e7");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, width, height);

  ctx.strokeStyle = "rgba(18, 22, 30, 0.12)";
  ctx.lineWidth = 3;
  drawRoundedRect(2, 2, width - 4, height - 4, 18);
  ctx.stroke();

  for (let index = 0; index < state.currentRacers.length; index += 1) {
    const y = top + index * laneHeight;

    if (index % 2 === 0) {
      ctx.fillStyle = "rgba(17, 20, 28, 0.035)";
      ctx.fillRect(
        trackLeft - 20,
        y - laneHeight * 0.42,
        trackRight - trackLeft + 40,
        laneHeight * 0.84,
      );
    }

    ctx.strokeStyle = "rgba(17, 20, 28, 0.08)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(trackLeft - 20, y + laneHeight * 0.5);
    ctx.lineTo(trackRight + 20, y + laneHeight * 0.5);
    ctx.stroke();
  }

  for (let mark = 0; mark <= 6; mark += 1) {
    const x = trackLeft + ((trackRight - trackLeft) / 6) * mark;
    ctx.strokeStyle =
      mark === 6 ? "rgba(17, 20, 28, 0.22)" : "rgba(17, 20, 28, 0.08)";
    ctx.lineWidth = mark === 6 ? 3 : 1;
    ctx.beginPath();
    ctx.moveTo(x, top - laneHeight * 0.65);
    ctx.lineTo(x, height - 24);
    ctx.stroke();
  }
}

function drawSphere(x, y, radius, color, depth, badge) {
  const frontness = (depth + 1) / 2;
  const glowRadius = radius * (1.45 + frontness * 0.35);
  const shadowWidth = radius * (1.45 + frontness * 0.4);
  const shadowHeight = radius * (0.34 + frontness * 0.1);

  ctx.fillStyle = `rgba(0, 0, 0, ${0.12 + frontness * 0.12})`;
  ctx.beginPath();
  ctx.ellipse(x, y + radius + 6, shadowWidth, shadowHeight, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = `rgba(255, 255, 255, ${0.08 + frontness * 0.08})`;
  ctx.beginPath();
  ctx.arc(x, y, glowRadius, 0, Math.PI * 2);
  ctx.fill();

  const fill = ctx.createRadialGradient(
    x - radius * 0.34,
    y - radius * 0.4,
    radius * 0.18,
    x,
    y,
    radius,
  );
  fill.addColorStop(0, "rgba(255,255,255,0.88)");
  fill.addColorStop(0.18, color);
  fill.addColorStop(1, "rgba(0,0,0,0.18)");

  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = "rgba(17, 20, 28, 0.22)";
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = "rgba(16, 18, 22, 0.84)";
  ctx.font = `${Math.max(10, radius * 0.72)}px "IBM Plex Mono"`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(badge, x, y + 1);
}

function drawLaneLabel(racer, y) {
  ctx.fillStyle = "#5b6475";
  ctx.font = '13px "IBM Plex Mono"';
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText(String(racer.lane).padStart(2, "0"), 20, y);
}

function prepareRacersForBenchmark(results) {
  if (results.length === 0) {
    return [];
  }

  const metric = getRaceMetric();
  const sorted = [...results].sort(
    (a, b) => getMetricComparableValue(a, metric) - getMetricComparableValue(b, metric),
  );
  const logs = sorted.map((result) => Math.log10(getMetricSafeValue(result, metric)));
  const minLog = Math.min(...logs);
  const maxLog = Math.max(...logs);

  return sorted.map((result, index) => {
    const normalized =
      maxLog === minLog
        ? 1
        : 1 - (Math.log10(getMetricSafeValue(result, metric)) - minLog) / (maxLog - minLog);
    const speed = 0.2 + Math.pow(normalized, 0.88) * 0.82;
    const visualScore = 35 + normalized * 65;

    return {
      ...result,
      lane: index + 1,
      color: colorMap[result.languageId] ?? "#9098aa",
      badge: badgeMap[result.languageId] ?? result.languageName.slice(0, 2),
      speed,
      metricValue: getMetricComparableValue(result, metric),
      visualScore,
      depthSpeed: 0.9 + (index % 5) * 0.18,
      depthPhase: index * 0.75,
      bobPhase: index * 0.46,
    };
  });
}

function buildLeaderboardChips(racer) {
  const metric = getRaceMetric();
  const chips = [
    `<span class="chip primary">${metric.chipLabel} ${metric.formatValue(racer)}</span>`,
  ];

  if (metric.id !== "runtime") {
    chips.push(`<span class="chip">run ${formatMs(racer.meanMs)}</span>`);
  }

  if (metric.id !== "compile") {
    chips.push(
      racer.compileMs !== null
        ? `<span class="chip compile">compile ${formatMs(racer.compileMs)}</span>`
        : `<span class="chip compile">compile none</span>`,
    );
  }

  if (metric.id !== "total") {
    chips.push(
      `<span class="chip total">total ${formatMs(racer.meanMs + (racer.compileMs ?? 0))}</span>`,
    );
  }

  if (metric.id !== "normalized") {
    chips.push(`<span class="chip speed">score ${racer.visualScore.toFixed(1)}</span>`);
  }

  return chips.join("");
}

function buildLeaderboard() {
  leaderboardRows.innerHTML = "";

  if (state.currentRacers.length === 0) {
    const empty = document.createElement("article");
    empty.className = "leaderboard-empty";
    empty.textContent = `No languages match the ${getLanguageFilter().label} filter for this benchmark.`;
    leaderboardRows.appendChild(empty);
    return;
  }

  for (const racer of state.currentRacers) {
    const row = document.createElement("article");
    row.className = "language-row";
    row.innerHTML = `
      <div class="lane-number">${String(racer.lane).padStart(2, "0")}</div>
      <div class="logo-badge" style="background:${racer.color}">${racer.badge}</div>
      <div class="row-main">
        <div class="row-top">
          <strong>${racer.languageName}</strong>
          <span class="meta">${racer.version}</span>
        </div>
        <div class="row-chips">
          ${buildLeaderboardChips(racer)}
        </div>
      </div>
    `;

    leaderboardRows.appendChild(row);
  }
}

function getBenchmarkResults(benchmarkId) {
  return state.dataset.results.filter((result) => result.benchmarkId === benchmarkId);
}

function getFilteredBenchmarkResults(benchmarkId) {
  const filter = getLanguageFilter();
  return getBenchmarkResults(benchmarkId).filter((result) => filter.matches(result));
}

function getBenchmarkStats(benchmarkId) {
  const rawResults = getFilteredBenchmarkResults(benchmarkId);
  const totalResults = getBenchmarkResults(benchmarkId);
  const results = prepareRacersForBenchmark(rawResults);
  const fastest = results[0] ?? null;
  const slowest = results.at(-1) ?? null;
  const compileCount = rawResults.filter((result) => result.compileMs !== null).length;

  return {
    results,
    fastest,
    slowest,
    compileCount,
    languageCount: results.length,
    totalLanguageCount: totalResults.length,
  };
}

function buildBenchmarkFocus() {
  if (!state.currentBenchmark) {
    benchmarkFocus.innerHTML = "";
    return;
  }

  const stats = getBenchmarkStats(state.currentBenchmark.id);
  const metric = getRaceMetric();
  const fastestLabel = stats.fastest
    ? `${stats.fastest.languageName} ${metric.formatValue(stats.fastest)}`
    : "No results yet";
  const slowestLabel = stats.slowest
    ? `${stats.slowest.languageName} ${metric.formatValue(stats.slowest)}`
    : "No results yet";

  benchmarkFocus.innerHTML = `
    <div class="focus-head">
      <p class="focus-kicker">Selected Benchmark</p>
      <h4>${state.currentBenchmark.label}</h4>
      <p class="focus-description">${state.currentBenchmark.description}</p>
    </div>
    <div class="focus-stats">
      <div class="focus-stat">
        <span class="focus-label">Leader</span>
        <strong>${fastestLabel}</strong>
      </div>
      <div class="focus-stat">
        <span class="focus-label">Last</span>
        <strong>${slowestLabel}</strong>
      </div>
      <div class="focus-stat">
        <span class="focus-label">Visible</span>
        <strong>${stats.languageCount}/${stats.totalLanguageCount} shown</strong>
      </div>
      <div class="focus-stat">
        <span class="focus-label">Filter</span>
        <strong>${getLanguageFilter().label}</strong>
      </div>
    </div>
  `;
}

function buildRaceMetricControls() {
  raceMetricPicker.innerHTML = "";

  for (const metric of raceMetrics) {
    const card = document.createElement("label");
    card.className = "metric-card";
    if (metric.id === state.raceMetricMode) {
      card.classList.add("is-active");
    }

    card.innerHTML = `
      <input
        type="radio"
        name="race-metric"
        value="${metric.id}"
        ${metric.id === state.raceMetricMode ? "checked" : ""}
      />
      <span class="metric-title">${metric.label}</span>
      <span class="metric-description">${metric.description}</span>
    `;

    card.querySelector("input").addEventListener("change", () => {
      state.raceMetricMode = metric.id;
      if (state.selectedBenchmarkId) {
        setBenchmark(state.selectedBenchmarkId);
      } else {
        buildRaceMetricControls();
      }
    });

    raceMetricPicker.appendChild(card);
  }
}

function updateMetricModeHint() {
  metricModeHint.textContent = getRaceMetric().hint;
}

function buildLanguageFilterControls() {
  languageFilterPicker.innerHTML = "";

  for (const filter of languageFilters) {
    const card = document.createElement("label");
    card.className = "filter-card";
    if (filter.id === state.languageFilterMode) {
      card.classList.add("is-active");
    }

    card.innerHTML = `
      <input
        type="radio"
        name="language-filter"
        value="${filter.id}"
        ${filter.id === state.languageFilterMode ? "checked" : ""}
      />
      <span class="filter-title">${filter.label}</span>
      <span class="filter-description">${filter.description}</span>
    `;

    card.querySelector("input").addEventListener("change", () => {
      state.languageFilterMode = filter.id;
      if (state.selectedBenchmarkId) {
        setBenchmark(state.selectedBenchmarkId);
      } else {
        buildLanguageFilterControls();
      }
    });

    languageFilterPicker.appendChild(card);
  }
}

function updateLanguageFilterHint() {
  languageFilterHint.textContent = getLanguageFilter().hint;
}

function buildDatasetModeControls() {
  datasetSourcePicker.innerHTML = "";
  generationScopePicker.innerHTML = "";

  for (const source of datasetSources) {
    const card = document.createElement("label");
    card.className = "mode-card";
    if (source.id === state.datasetSourceMode) {
      card.classList.add("is-active");
    }
    const isAvailable = source.id !== "imported" || Boolean(state.datasetCache.imported);
    if (!isAvailable) {
      card.classList.add("is-disabled");
    }
    const description =
      source.id === "imported" && state.importedDatasetMeta?.name
        ? `Uses ${state.importedDatasetMeta.name} loaded in this browser session.`
        : source.description;

    card.innerHTML = `
      <input
        type="radio"
        name="dataset-source"
        value="${source.id}"
        ${source.id === state.datasetSourceMode ? "checked" : ""}
        ${isAvailable ? "" : "disabled"}
      />
      <span class="mode-title">${source.label}</span>
      <span class="mode-description">${description}</span>
    `;

    card.querySelector("input").addEventListener("change", async () => {
      if (source.id === state.datasetSourceMode) {
        return;
      }

      try {
        await loadDataset({
          sourceMode: source.id,
          preserveSelection: true,
        });
      } catch (error) {
        console.error(error);
        statusText.textContent = error.message;
        buildDatasetModeControls();
      }
    });

    datasetSourcePicker.appendChild(card);
  }

  for (const scope of generationScopes) {
    const card = document.createElement("label");
    card.className = "mode-card";
    if (scope.id === state.generationScopeMode) {
      card.classList.add("is-active");
    }

    const description =
      scope.id === "selected" && state.currentBenchmark
        ? `${scope.description} Current pick: ${state.currentBenchmark.label}.`
        : scope.description;

    card.innerHTML = `
      <input
        type="radio"
        name="generation-scope"
        value="${scope.id}"
        ${scope.id === state.generationScopeMode ? "checked" : ""}
      />
      <span class="mode-title">${scope.label}</span>
      <span class="mode-description">${description}</span>
    `;

    card.querySelector("input").addEventListener("change", () => {
      state.generationScopeMode = scope.id;
      buildDatasetModeControls();
      updateDatasetModeHint();
    });

    generationScopePicker.appendChild(card);
  }
}

function updateDatasetModeHint() {
  const sourceText =
    state.datasetSourceMode === "imported"
      ? "Viewing a JSON dataset imported into this browser session."
      :
    state.datasetSourceMode === "sample"
      ? "Viewing the built-in sample snapshot."
      : "Viewing the latest local benchmark dataset.";
  const scopeText =
    state.generationScopeMode === "selected" && state.currentBenchmark
      ? `Generate Data will run only ${state.currentBenchmark.label}.`
      : "Generate Data will run the full benchmark suite.";

  datasetModeHint.textContent = `${sourceText} ${scopeText}`;
}

function updateIoHint() {
  const source =
    state.datasetSourceMode === "imported"
      ? `Imported dataset is active${state.importedDatasetMeta?.name ? `: ${state.importedDatasetMeta.name}` : "."}`
      : state.datasetSourceMode === "sample"
        ? "Sample snapshot is active."
        : "Latest local dataset is active.";
  ioHint.textContent = `${source} Downloads always use the dataset currently loaded in the UI.`;
}

function buildBenchmarkPicker() {
  benchmarkPicker.innerHTML = "";
  const metric = getRaceMetric();

  for (const benchmark of state.dataset.benchmarks) {
    const stats = getBenchmarkStats(benchmark.id);
    const card = document.createElement("label");
    card.className = "benchmark-card";
    if (benchmark.id === state.selectedBenchmarkId) {
      card.classList.add("is-active");
    }

    card.innerHTML = `
      <input
        type="radio"
        name="benchmark"
        value="${benchmark.id}"
        ${benchmark.id === state.selectedBenchmarkId ? "checked" : ""}
      />
      <span class="benchmark-card-head">
        <span class="benchmark-title">${benchmark.label}</span>
        <span class="benchmark-count">${stats.languageCount}/${stats.totalLanguageCount} shown</span>
      </span>
      <span class="benchmark-description">${benchmark.description}</span>
      <span class="benchmark-meta">
        <span>leader ${stats.fastest ? metric.formatValue(stats.fastest) : "n/a"}</span>
        <span>${stats.fastest?.languageName ?? "no data"}</span>
      </span>
    `;

    card.querySelector("input").addEventListener("change", () => {
      setBenchmark(benchmark.id);
    });

    benchmarkPicker.appendChild(card);
  }
}

function setBenchmark(benchmarkId) {
  const benchmark = state.dataset.benchmarks.find((item) => item.id === benchmarkId);
  const results = getFilteredBenchmarkResults(benchmarkId);
  const metric = getRaceMetric();
  const filter = getLanguageFilter();

  state.selectedBenchmarkId = benchmarkId;
  state.currentBenchmark = benchmark;
  state.currentRacers = prepareRacersForBenchmark(results);

  leaderboardHint.textContent = `${benchmark.label} • ${filter.label.toLowerCase()} • ordered by ${metric.label.toLowerCase()}`;
  canvasNote.textContent = `${benchmark.description} Motion is paced by ${metric.label.toLowerCase()} with the ${filter.label.toLowerCase()} filter active.`;
  trackStartLabel.textContent = `${benchmark.label} • ${metric.shortLabel}`;
  trackFinishLabel.textContent = metric.finishLabel;
  if (!state.serverStatus?.generation?.running) {
    statusText.textContent = getDefaultRaceStatusText();
  }

  buildRaceMetricControls();
  updateMetricModeHint();
  buildLanguageFilterControls();
  updateLanguageFilterHint();
  buildDatasetModeControls();
  updateDatasetModeHint();
  buildBenchmarkPicker();
  buildBenchmarkFocus();
  buildLeaderboard();
  resizeCanvas();
  resetAnimation();

  if (state.paused) {
    render(performance.now());
  }
}

function applyDataset(dataset, { sourceMode = state.datasetSourceMode, preserveSelection = false } = {}) {
  const previousSelection = preserveSelection ? state.selectedBenchmarkId : null;
  state.dataset = dataset;
  state.datasetSourceMode = sourceMode;
  state.selectedBenchmarkId =
    previousSelection && dataset.benchmarks.some((item) => item.id === previousSelection)
      ? previousSelection
      : dataset.benchmarks[0]?.id ?? null;

  const generatedAt = new Date(dataset.generatedAt).toLocaleString();
  const targetCount = dataset.runner?.targetLanguageCount ?? dataset.environment.availableLanguages.length;
  const sourceLabel =
    sourceMode === "imported"
      ? "Imported JSON dataset"
      : sourceMode === "sample"
        ? "Sample snapshot"
        : "Latest local run";
  datasetSummary.textContent = `${sourceLabel} • Generated ${generatedAt} on ${dataset.environment.cpus}. ${dataset.environment.availableLanguages.length}/${targetCount} local language toolchains measured.`;

  updateIoHint();
  setBenchmark(state.selectedBenchmarkId);
}

function updateToolchainSummary(status) {
  const installed = status.toolchains.filter((toolchain) => toolchain.installed);
  const missing = status.toolchains.filter((toolchain) => !toolchain.installed);
  const base = `Top-20 benchmark set: ${installed.length}/${status.toolchains.length} toolchains installed locally.`;

  if (missing.length === 0) {
    toolchainSummary.textContent = `${base} Everything in the target set is ready to run.`;
    return;
  }

  toolchainSummary.textContent = `${base} Missing right now: ${missing
    .map((toolchain) => toolchain.name)
    .join(", ")}.`;
}

function renderProgressEvents(events) {
  progressEvents.innerHTML = "";
  progressEventCount.textContent = `${events.length} update${events.length === 1 ? "" : "s"}`;

  if (events.length === 0) {
    const empty = document.createElement("p");
    empty.className = "progress-empty";
    empty.textContent = "No generation events yet. Use Generate Data to run the local suite.";
    progressEvents.appendChild(empty);
    return;
  }

  for (const event of [...events].reverse()) {
    const row = document.createElement("article");
    row.className = "progress-event";
    row.innerHTML = `
      <span class="progress-event-time">${formatShortTime(event.at)}</span>
      <span class="progress-event-detail">${event.detail}</span>
    `;
    progressEvents.appendChild(row);
  }
}

function updateProgressPanel(status) {
  const summary = status.generation.summary;
  const suiteDone = summary.completedBenchmarkCount + summary.skippedBenchmarkCount;
  const suiteTotal = summary.totalBenchmarkCount;
  const languageDone = summary.completedLanguageJobs + summary.failedLanguageJobs;
  const languageTotal = summary.totalLanguageJobs;
  const activeLanguages = summary.runningLanguages.map((item) => item.languageName);

  suiteProgressText.textContent = `${suiteDone} / ${suiteTotal || 0} benchmarks`;
  suiteProgressBar.style.width = `${clampPercent(suiteDone, suiteTotal)}%`;

  languageProgressText.textContent = `${languageDone} / ${languageTotal || 0} complete`;
  languageProgressBar.style.width = `${clampPercent(languageDone, languageTotal)}%`;

  currentBenchmarkText.textContent = summary.currentBenchmarkLabel ?? "Waiting to start";
  currentLanguageText.textContent =
    activeLanguages.length > 0
      ? `Running now: ${activeLanguages.join(", ")}`
      : status.generation.running
        ? "Preparing next language jobs..."
        : "No active language jobs";

  runnerStatsText.textContent =
    summary.installedLanguageCount > 0
      ? `${summary.installedLanguageCount}/${summary.targetLanguageCount} langs • concurrency ${summary.concurrency}`
      : "Top-20 local run";

  if (status.generation.running) {
    generationHeadline.textContent =
      summary.currentBenchmarkLabel
        ? `Generating data live: ${summary.currentBenchmarkLabel}`
        : "Starting local benchmark generation...";
    generationTimingText.textContent = `Started at ${formatShortTime(status.generation.lastStartedAt)}`;
  } else if (status.generation.lastError) {
    generationHeadline.textContent = "Generation stopped with an error";
    generationTimingText.textContent = `Last failure at ${formatShortTime(status.generation.progress.at(-1)?.at)}`;
  } else if (status.generation.lastCompletedAt) {
    generationHeadline.textContent = "Latest dataset finished successfully";
    generationTimingText.textContent = `Completed at ${formatShortTime(status.generation.lastCompletedAt)}`;
  } else if (status.dataset?.exists) {
    generationHeadline.textContent = "Idle with a generated dataset loaded";
    generationTimingText.textContent = `Dataset on disk from ${formatShortTime(status.dataset.generatedAt)}`;
  } else {
    generationHeadline.textContent = "Idle and ready to regenerate data";
    generationTimingText.textContent = "Polling the local benchmark server";
  }

  renderProgressEvents(summary.recentEvents ?? []);
}

function describeProgress(status) {
  const latest = status.generation.progress.at(-1);
  if (!latest) {
    return "Running local benchmarks...";
  }

  if (latest.type === "suite-start") {
    return `Generating real local data with ${latest.installedLanguageCount} languages at concurrency ${latest.concurrency}.`;
  }

  if (latest.type === "benchmark-start") {
    return `Running ${latest.benchmarkLabel} across installed languages...`;
  }

  if (latest.type === "language-start") {
    return `Benchmarking ${latest.languageName} on ${latest.benchmarkLabel}...`;
  }

  if (latest.type === "language-complete") {
    return `${latest.languageName} finished ${latest.benchmarkLabel} at ${latest.meanMs.toFixed(2)} ms.`;
  }

  if (latest.type === "language-error") {
    return `${latest.languageName} failed on ${latest.benchmarkLabel}: ${latest.error}`;
  }

  if (latest.type === "suite-error") {
    return `Last generation failed: ${latest.error}`;
  }

  if (latest.type === "suite-complete") {
    return `Generated new dataset at ${new Date(latest.generatedAt).toLocaleTimeString()}.`;
  }

  return "Running local benchmarks...";
}

function updateGenerateUi(status) {
  state.serverStatus = status;
  updateToolchainSummary(status);
  updateProgressPanel(status);

  if (status.generation.running) {
    generateButton.disabled = true;
    generateButton.textContent = "Generating...";
    statusText.textContent = describeProgress(status);
    return;
  }

  generateButton.disabled = false;
  generateButton.textContent = "Generate Data";

  if (status.generation.lastError) {
    statusText.textContent = `Last generation failed: ${status.generation.lastError}`;
    return;
  }

  const latestProgress = status.generation.progress.at(-1);
  if (latestProgress?.type === "suite-complete") {
    statusText.textContent = describeProgress(status);
    return;
  }

  statusText.textContent = getDefaultRaceStatusText();
}

async function loadServerStatus() {
  if (window.location.protocol === "file:") {
    toolchainSummary.textContent =
      "Generate Data requires the local app server. Use `npm run serve`.";
    generateButton.disabled = true;
    return null;
  }

  try {
    const response = await fetch("/api/status", { cache: "no-store" });
    if (!response.ok) {
      throw new Error(`Status request failed: ${response.status}`);
    }

    const status = await response.json();
    updateGenerateUi(status);
    return status;
  } catch (error) {
    console.error(error);
    toolchainSummary.textContent =
      "Could not reach the local benchmark server. Start it with `npm run serve`.";
    generateButton.disabled = true;
    generationHeadline.textContent = "Benchmark server is offline";
    generationTimingText.textContent = "Start the local app server to stream progress.";
    return null;
  }
}

function sleep(ms) {
  return new Promise((resolve) => {
    window.setTimeout(resolve, ms);
  });
}

async function waitForGenerationToFinish() {
  if (state.generationPollPromise) {
    return state.generationPollPromise;
  }

  state.generationPollPromise = (async () => {
    while (true) {
      await sleep(generationPollIntervalMs);
      const status = await loadServerStatus();

      if (!status) {
        throw new Error("Lost connection to the local benchmark server.");
      }

      if (!status.generation.running) {
        if (status.generation.lastError) {
          throw new Error(status.generation.lastError);
        }
        return status;
      }
    }
  })();

  try {
    return await state.generationPollPromise;
  } finally {
    state.generationPollPromise = null;
  }
}

async function loadDataset(options = {}) {
  const {
    sourceMode = state.datasetSourceMode,
    force = false,
    preserveSelection = false,
  } = options;
  const source = datasetSources.find((item) => item.id === sourceMode) ?? datasetSources[0];

  if (!force && state.datasetCache[sourceMode]) {
    applyDataset(state.datasetCache[sourceMode], {
      sourceMode,
      preserveSelection,
    });
    return;
  }

  if (sourceMode === "imported") {
    if (state.datasetCache.imported) {
      applyDataset(state.datasetCache.imported, {
        sourceMode,
        preserveSelection,
      });
      return;
    }

    throw new Error("No imported dataset is loaded yet.");
  }

  if (window.location.protocol === "file:") {
    if (sourceMode === "latest" && window.__BENCHMARK_DATA__) {
      state.datasetCache.latest = window.__BENCHMARK_DATA__;
      applyDataset(window.__BENCHMARK_DATA__, {
        sourceMode,
        preserveSelection,
      });
      return;
    }

    throw new Error("Sample dataset mode requires the local app server.");
  }

  try {
    const response = await fetch(source.path, {
      cache: "no-store",
    });
    if (!response.ok) {
      throw new Error(`Failed to load benchmark data: ${response.status}`);
    }

    const dataset = await response.json();
    state.datasetCache[sourceMode] = dataset;
    applyDataset(dataset, { sourceMode, preserveSelection });
    return;
  } catch (error) {
    if (sourceMode === "latest" && window.__BENCHMARK_DATA__) {
      state.datasetCache.latest = window.__BENCHMARK_DATA__;
      applyDataset(window.__BENCHMARK_DATA__, {
        sourceMode,
        preserveSelection,
      });
      return;
    }

    throw error;
  }
}

downloadJsonButton.addEventListener("click", () => {
  if (!state.dataset) {
    statusText.textContent = "No dataset is loaded yet.";
    return;
  }

  const filename = `benchmark-race-${slugify(state.datasetSourceMode)}-${formatDateSlug(state.dataset.generatedAt)}.json`;
  triggerDownload(filename, `${JSON.stringify(state.dataset, null, 2)}\n`, "application/json");
  statusText.textContent = "Downloaded benchmark dataset as JSON";
});

downloadCsvButton.addEventListener("click", () => {
  if (!state.dataset) {
    statusText.textContent = "No dataset is loaded yet.";
    return;
  }

  const filename = `benchmark-race-${slugify(state.datasetSourceMode)}-${formatDateSlug(state.dataset.generatedAt)}.csv`;
  triggerDownload(filename, `${buildDatasetCsv(state.dataset)}\n`, "text/csv;charset=utf-8");
  statusText.textContent = "Downloaded benchmark dataset as CSV";
});

importJsonButton.addEventListener("click", () => {
  importJsonInput.click();
});

importJsonInput.addEventListener("change", async (event) => {
  const file = event.target.files?.[0];
  if (!file) {
    return;
  }

  try {
    const text = await file.text();
    const dataset = JSON.parse(text);
    validateImportedDataset(dataset);
    state.datasetCache.imported = dataset;
    state.importedDatasetMeta = {
      name: file.name,
      importedAt: new Date().toISOString(),
      size: file.size,
    };
    persistImportedDataset();
    await loadDataset({
      sourceMode: "imported",
      force: true,
      preserveSelection: true,
    });
    statusText.textContent = `Loaded imported dataset: ${file.name}`;
  } catch (error) {
    console.error(error);
    statusText.textContent = error.message;
  } finally {
    importJsonInput.value = "";
  }
});

function render(now) {
  const width = canvas.clientWidth;
  const height = parseFloat(canvas.style.height);
  const elapsed = getElapsed(now);
  const depthMultiplier = getDepthMultiplier();
  const top = 44;
  const laneHeight = (height - 70) / Math.max(1, state.currentRacers.length);
  const trackLeft = 70;
  const trackRight = width - 34;
  const trackWidth = trackRight - trackLeft;

  drawBackground(width, height, trackLeft, trackRight, top, laneHeight);

  if (state.currentRacers.length === 0) {
    drawEmptyTrackState(width, height);
    if (!state.paused) {
      requestAnimationFrame(render);
    }
    return;
  }

  const frameItems = state.currentRacers.map((racer, index) => {
    const laneY = top + laneHeight * index + laneHeight * 0.5;
    const motion = getRacerMotion(
      racer,
      elapsed,
      laneY,
      trackLeft,
      trackWidth,
      depthMultiplier,
    );
    return { racer, laneY, ...motion };
  });

  for (const item of frameItems) {
    drawLaneLabel(item.racer, item.laneY);
  }

  const sortedForDepth = [...frameItems].sort((a, b) => a.depth - b.depth);
  for (const item of sortedForDepth) {
    const trailCount = 4;
    for (let trail = trailCount; trail >= 1; trail -= 1) {
      const priorMotion = getRacerMotion(
        item.racer,
        elapsed - trail * 170,
        item.laneY,
        trackLeft,
        trackWidth,
        depthMultiplier,
      );
      const trailRadius = Math.max(3, priorMotion.radius - trail * 1.6);
      const alpha = Math.max(0.05, 0.2 - trail * 0.035);

      ctx.globalAlpha = alpha;
      ctx.beginPath();
      ctx.arc(priorMotion.x, priorMotion.y, trailRadius, 0, Math.PI * 2);
      ctx.fillStyle = item.racer.color;
      ctx.fill();

      ctx.fillStyle = `rgba(0,0,0,${0.05 + ((priorMotion.depth + 1) / 2) * 0.05})`;
      ctx.beginPath();
      ctx.ellipse(
        priorMotion.x,
        priorMotion.y + trailRadius + 5,
        trailRadius * 1.35,
        trailRadius * 0.42,
        0,
        0,
        Math.PI * 2,
      );
      ctx.fill();
      ctx.globalAlpha = 1;
    }

    drawSphere(
      item.x,
      item.y,
      item.radius,
      item.racer.color,
      item.depth,
      item.racer.badge,
    );
  }

  ctx.fillStyle = "#5f697c";
  ctx.font = '12px "IBM Plex Mono"';
  ctx.textAlign = "right";
  ctx.textBaseline = "alphabetic";
  ctx.fillText("launch together", trackLeft + 86, 26);
  ctx.fillText(`bounce on ${getRaceMetric().finishLabel}`, trackRight, 26);

  if (!state.paused) {
    requestAnimationFrame(render);
  }
}

pauseButton.addEventListener("click", () => {
  if (state.paused) {
    state.paused = false;
    state.pausedDuration += performance.now() - state.pauseStartedAt;
    state.pauseStartedAt = null;
    pauseButton.textContent = "Pause";
    statusText.textContent = getDefaultRaceStatusText();
    requestAnimationFrame(render);
    return;
  }

  state.paused = true;
  state.pauseStartedAt = performance.now();
  pauseButton.textContent = "Resume";
  statusText.textContent = "Paused";
});

restartButton.addEventListener("click", () => {
  resetAnimation({ unpause: true });
  statusText.textContent = `Restarted ${getRaceMetric().label.toLowerCase()} race from the common start line`;
});

depthButton.addEventListener("click", () => {
  state.depthPresetIndex = (state.depthPresetIndex + 1) % depthPresets.length;
  depthButton.textContent = `Depth x${depthPresets[state.depthPresetIndex].toFixed(1)}`;
  statusText.textContent = `${getRaceMetric().label} depth pulse set to x${depthPresets[state.depthPresetIndex].toFixed(1)}`;
});

generateButton.addEventListener("click", async () => {
  if (window.location.protocol === "file:") {
    statusText.textContent = "Generate Data works only through the local app server.";
    return;
  }

  generateButton.disabled = true;
  generateButton.textContent = "Generating...";
  const benchmarkIds =
    state.generationScopeMode === "selected" && state.selectedBenchmarkId
      ? [state.selectedBenchmarkId]
      : undefined;
  statusText.textContent = benchmarkIds
    ? `Running ${state.currentBenchmark.label} locally...`
    : "Running local benchmarks...";

  try {
    const response = await fetch("/api/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        benchmarkIds,
      }),
    });
    const payload = await response.json();

    if (!response.ok || !payload.ok) {
      throw new Error(payload.error || payload.message || "Benchmark generation failed.");
    }

    await loadServerStatus();
    await waitForGenerationToFinish();
    await loadDataset({
      sourceMode: "latest",
      force: true,
      preserveSelection: true,
    });
    await loadServerStatus();
    state.datasetSourceMode = "latest";
    resetAnimation({ unpause: true });
  } catch (error) {
    console.error(error);
    generateButton.disabled = false;
    generateButton.textContent = "Generate Data";
    statusText.textContent = error.message;
  }
});

window.addEventListener("resize", () => {
  resizeCanvas();
  if (state.paused) {
    render(performance.now());
  }
});

async function boot() {
  try {
    restoreImportedDatasetFromStorage();
    const status = await loadServerStatus();
    await loadDataset({ sourceMode: state.datasetSourceMode });
    resizeCanvas();
    requestAnimationFrame(render);

    if (status?.generation.running) {
      waitForGenerationToFinish()
        .then(async () => {
          await loadDataset({
            sourceMode: "latest",
            force: true,
            preserveSelection: true,
          });
          await loadServerStatus();
          resetAnimation({ unpause: true });
        })
        .catch((error) => {
          console.error(error);
          statusText.textContent = error.message;
        });
    }
  } catch (error) {
    console.error(error);
    datasetSummary.textContent = window.location.protocol === "file:"
      ? "Dataset script was not found next to this file. Run `npm run benchmark` again or open via `npm run serve`."
      : "Dataset could not be loaded. Run `npm run benchmark` first.";
    statusText.textContent = "Waiting for local benchmark data";
  }
}

boot();
