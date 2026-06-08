import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";

const execFileAsync = promisify(execFile);

export const benchmarkDefinitions = [
  {
    id: "million-loops",
    label: "1 Million Loops",
    description: "1,000,000 integer-mix loop iterations measured inside the program.",
  },
  {
    id: "fibonacci-36",
    label: "Recursive Fibonacci (36)",
    description: "Computes fibonacci(36) recursively to expose CPU and recursion overhead.",
  },
  {
    id: "complex-equations",
    label: "Complex Equations",
    description: "250,000 iterations of trigonometric and square-root based expressions.",
  },
  {
    id: "array-weighted-sum",
    label: "Array Weighted Sum",
    description: "200,000 generated integers accumulated with positional weights.",
  },
  {
    id: "prime-sieve-200k",
    label: "Prime Sieve (200k)",
    description: "Sieve of Eratosthenes up to 200,000 with summed prime values.",
  },
  {
    id: "gcd-batch",
    label: "GCD Batch",
    description: "200,000 Euclidean gcd computations over deterministic integer pairs.",
  },
  {
    id: "matrix-48",
    label: "Matrix 48x48",
    description: "48x48 dense matrix multiplication with a deterministic floating-point checksum.",
  },
  {
    id: "dot-product",
    label: "Dot Product",
    description: "300,000 element floating-point dot product over generated vectors.",
  },
  {
    id: "collatz-50k",
    label: "Collatz 50k",
    description: "50,000 Collatz step counts accumulated over deterministic seeds.",
  },
  {
    id: "branchy-arithmetic",
    label: "Branchy Arithmetic",
    description: "1,000,000 branch-heavy arithmetic updates with deterministic integer output.",
  },
];

export const targetLanguageIds = [
  "c",
  "cpp",
  "objc",
  "swift",
  "go",
  "java",
  "kotlin",
  "node",
  "python",
  "ruby",
  "perl",
  "php",
  "lua",
  "rust",
  "csharp",
  "julia",
  "r",
  "fortran",
  "scala",
  "zig",
];

function mean(values) {
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function stddev(values) {
  if (values.length <= 1) {
    return 0;
  }

  const avg = mean(values);
  const variance =
    values.reduce((sum, value) => sum + (value - avg) ** 2, 0) / values.length;
  return Math.sqrt(variance);
}

function round(value) {
  return Number(value.toFixed(4));
}

async function resolveCommand(candidates) {
  for (const candidate of candidates) {
    try {
      const { stdout } = await execFileAsync("which", [candidate]);
      const resolved = stdout.trim().split("\n")[0];
      if (resolved) {
        return resolved;
      }
    } catch {
      // Try the next candidate.
    }
  }

  return null;
}

async function runCommand(command, args, options = {}) {
  const { stdout, stderr } = await execFileAsync(command, args, {
    cwd: options.cwd,
    timeout: options.timeout ?? 240_000,
    maxBuffer: 20 * 1024 * 1024,
  });
  return { stdout: stdout.trim(), stderr: stderr.trim() };
}

async function measureCompile(command, args, cwd) {
  const start = performance.now();
  await runCommand(command, args, { cwd, timeout: 600_000 });
  return round(performance.now() - start);
}

async function runMeasuredProgram(command, args, cwd) {
  const { stdout, stderr } = await runCommand(command, args, { cwd, timeout: 600_000 });
  const output = stdout || stderr;
  const parsed = JSON.parse(output);

  if (
    typeof parsed.elapsed_ms !== "number" ||
    (typeof parsed.checksum !== "number" && typeof parsed.checksum !== "string")
  ) {
    throw new Error(`Unexpected program output: ${output}`);
  }

  return parsed;
}

async function getVersionString(definition, commands) {
  const [command, args] = definition.versionCommand(commands);
  const { stdout, stderr } = await runCommand(command, args);
  return (stdout || stderr).split("\n")[0].trim();
}

function toCsvRow(columns) {
  return columns
    .map((value) => {
      const stringValue = String(value ?? "");
      return `"${stringValue.replaceAll('"', '""')}"`;
    })
    .join(",");
}

async function mapWithConcurrency(items, concurrency, worker) {
  const results = new Array(items.length);
  const limit = Math.max(1, Math.min(concurrency, items.length || 1));
  let nextIndex = 0;

  async function runWorker() {
    while (true) {
      const currentIndex = nextIndex;
      nextIndex += 1;

      if (currentIndex >= items.length) {
        return;
      }

      results[currentIndex] = await worker(items[currentIndex], currentIndex);
    }
  }

  await Promise.all(Array.from({ length: limit }, () => runWorker()));
  return results;
}

function getDefaultConcurrency() {
  const envValue = Number.parseInt(process.env.BENCHMARK_CONCURRENCY ?? "", 10);
  if (Number.isFinite(envValue) && envValue > 0) {
    return envValue;
  }

  const cpuCount =
    typeof os.availableParallelism === "function"
      ? os.availableParallelism()
      : os.cpus().length;

  return Math.max(2, Math.min(6, cpuCount));
}

function parseCsvEnv(name) {
  const raw = process.env[name]?.trim();
  if (!raw) {
    return null;
  }

  return raw
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);
}

const benchmarkTemplates = {
  c: {
    "million-loops": `#include <math.h>
#include <stdint.h>
#include <stdio.h>
#include <time.h>

static double elapsed_ms(struct timespec start, struct timespec end) {
  return (double)(end.tv_sec - start.tv_sec) * 1000.0 +
         (double)(end.tv_nsec - start.tv_nsec) / 1000000.0;
}

int main(void) {
  volatile uint64_t acc = 0;
  struct timespec start, end;
  clock_gettime(CLOCK_MONOTONIC, &start);
  for (uint64_t i = 0; i < 1000000ULL; ++i) {
    acc += (i * 31ULL + 7ULL) % 1000003ULL;
  }
  clock_gettime(CLOCK_MONOTONIC, &end);
  printf("{\\"elapsed_ms\\":%.6f,\\"checksum\\":%llu}\\n", elapsed_ms(start, end), acc);
  return 0;
}
`,
    "fibonacci-36": `#include <stdint.h>
#include <stdio.h>
#include <time.h>

static uint64_t fib(uint64_t n) {
  if (n < 2) return n;
  return fib(n - 1) + fib(n - 2);
}

static double elapsed_ms(struct timespec start, struct timespec end) {
  return (double)(end.tv_sec - start.tv_sec) * 1000.0 +
         (double)(end.tv_nsec - start.tv_nsec) / 1000000.0;
}

int main(void) {
  struct timespec start, end;
  clock_gettime(CLOCK_MONOTONIC, &start);
  uint64_t result = fib(36);
  clock_gettime(CLOCK_MONOTONIC, &end);
  printf("{\\"elapsed_ms\\":%.6f,\\"checksum\\":%llu}\\n", elapsed_ms(start, end), result);
  return 0;
}
`,
    "complex-equations": `#include <math.h>
#include <stdint.h>
#include <stdio.h>
#include <time.h>

static double elapsed_ms(struct timespec start, struct timespec end) {
  return (double)(end.tv_sec - start.tv_sec) * 1000.0 +
         (double)(end.tv_nsec - start.tv_nsec) / 1000000.0;
}

int main(void) {
  double acc = 0.0;
  struct timespec start, end;
  clock_gettime(CLOCK_MONOTONIC, &start);
  for (int i = 1; i <= 250000; ++i) {
    acc += sin(i * 0.001) * cos(i * 0.0002) + sqrt((double)((i % 97) + 1));
  }
  clock_gettime(CLOCK_MONOTONIC, &end);
  long long checksum = llround(acc * 1000.0);
  printf("{\\"elapsed_ms\\":%.6f,\\"checksum\\":%lld}\\n", elapsed_ms(start, end), checksum);
  return 0;
}
`,
  },
  cpp: {
    "million-loops": `#include <chrono>
#include <cstdint>
#include <iostream>

int main() {
  volatile std::uint64_t acc = 0;
  const auto start = std::chrono::steady_clock::now();
  for (std::uint64_t i = 0; i < 1000000ULL; ++i) {
    acc += (i * 31ULL + 7ULL) % 1000003ULL;
  }
  const auto elapsed =
      std::chrono::duration<double, std::milli>(std::chrono::steady_clock::now() - start).count();
  std::cout << "{\\"elapsed_ms\\":" << elapsed << ",\\"checksum\\":" << acc << "}\\n";
  return 0;
}
`,
    "fibonacci-36": `#include <chrono>
#include <cstdint>
#include <iostream>

static std::uint64_t fib(std::uint64_t n) {
  if (n < 2) return n;
  return fib(n - 1) + fib(n - 2);
}

int main() {
  const auto start = std::chrono::steady_clock::now();
  const auto result = fib(36);
  const auto elapsed =
      std::chrono::duration<double, std::milli>(std::chrono::steady_clock::now() - start).count();
  std::cout << "{\\"elapsed_ms\\":" << elapsed << ",\\"checksum\\":" << result << "}\\n";
  return 0;
}
`,
    "complex-equations": `#include <chrono>
#include <cmath>
#include <cstdint>
#include <iostream>

int main() {
  double acc = 0.0;
  const auto start = std::chrono::steady_clock::now();
  for (int i = 1; i <= 250000; ++i) {
    acc += std::sin(i * 0.001) * std::cos(i * 0.0002) + std::sqrt((i % 97) + 1.0);
  }
  const auto elapsed =
      std::chrono::duration<double, std::milli>(std::chrono::steady_clock::now() - start).count();
  const auto checksum = static_cast<long long>(std::llround(acc * 1000.0));
  std::cout << "{\\"elapsed_ms\\":" << elapsed << ",\\"checksum\\":" << checksum << "}\\n";
  return 0;
}
`,
  },
  objc: {
    "million-loops": `#import <Foundation/Foundation.h>
#include <stdint.h>
#include <stdio.h>

int main(void) {
  @autoreleasepool {
    volatile uint64_t acc = 0;
    const CFAbsoluteTime start = CFAbsoluteTimeGetCurrent();
    for (uint64_t i = 0; i < 1000000ULL; ++i) {
      acc += (i * 31ULL + 7ULL) % 1000003ULL;
    }
    const double elapsed = (CFAbsoluteTimeGetCurrent() - start) * 1000.0;
    printf("{\\"elapsed_ms\\":%.6f,\\"checksum\\":%llu}\\n", elapsed, acc);
  }
  return 0;
}
`,
    "fibonacci-36": `#import <Foundation/Foundation.h>
#include <stdint.h>
#include <stdio.h>

static uint64_t fib(uint64_t n) {
  if (n < 2) return n;
  return fib(n - 1) + fib(n - 2);
}

int main(void) {
  @autoreleasepool {
    const CFAbsoluteTime start = CFAbsoluteTimeGetCurrent();
    const uint64_t result = fib(36);
    const double elapsed = (CFAbsoluteTimeGetCurrent() - start) * 1000.0;
    printf("{\\"elapsed_ms\\":%.6f,\\"checksum\\":%llu}\\n", elapsed, result);
  }
  return 0;
}
`,
    "complex-equations": `#import <Foundation/Foundation.h>
#include <math.h>
#include <stdio.h>

int main(void) {
  @autoreleasepool {
    double acc = 0.0;
    const CFAbsoluteTime start = CFAbsoluteTimeGetCurrent();
    for (int i = 1; i <= 250000; ++i) {
      acc += sin(i * 0.001) * cos(i * 0.0002) + sqrt((double)((i % 97) + 1));
    }
    const double elapsed = (CFAbsoluteTimeGetCurrent() - start) * 1000.0;
    const long long checksum = llround(acc * 1000.0);
    printf("{\\"elapsed_ms\\":%.6f,\\"checksum\\":%lld}\\n", elapsed, checksum);
  }
  return 0;
}
`,
  },
  swift: {
    "million-loops": `import Foundation

var acc: UInt64 = 0
let start = DispatchTime.now().uptimeNanoseconds
for i in UInt64(0)..<1_000_000 {
    acc += (i * 31 + 7) % 1_000_003
}
let end = DispatchTime.now().uptimeNanoseconds
let elapsed = Double(end - start) / 1_000_000.0
print(String(format: "{\\"elapsed_ms\\":%.6f,\\"checksum\\":%llu}", elapsed, acc))
`,
    "fibonacci-36": `import Foundation

func fib(_ n: UInt64) -> UInt64 {
    if n < 2 { return n }
    return fib(n - 1) + fib(n - 2)
}

let start = DispatchTime.now().uptimeNanoseconds
let result = fib(36)
let end = DispatchTime.now().uptimeNanoseconds
let elapsed = Double(end - start) / 1_000_000.0
print(String(format: "{\\"elapsed_ms\\":%.6f,\\"checksum\\":%llu}", elapsed, result))
`,
    "complex-equations": `import Foundation

var acc = 0.0
let start = DispatchTime.now().uptimeNanoseconds
for i in 1...250_000 {
    acc += sin(Double(i) * 0.001) * cos(Double(i) * 0.0002) + sqrt(Double((i % 97) + 1))
}
let end = DispatchTime.now().uptimeNanoseconds
let elapsed = Double(end - start) / 1_000_000.0
let checksum = Int64((acc * 1000.0).rounded())
print(String(format: "{\\"elapsed_ms\\":%.6f,\\"checksum\\":%lld}", elapsed, checksum))
`,
  },
  go: {
    "million-loops": `package main

import (
  "fmt"
  "time"
)

func main() {
  var acc uint64 = 0
  start := time.Now()
  for i := uint64(0); i < 1000000; i++ {
    acc += (i*31 + 7) % 1000003
  }
  elapsed := float64(time.Since(start).Nanoseconds()) / 1e6
  fmt.Printf("{\\"elapsed_ms\\":%.6f,\\"checksum\\":%d}\\n", elapsed, acc)
}
`,
    "fibonacci-36": `package main

import (
  "fmt"
  "time"
)

func fib(n uint64) uint64 {
  if n < 2 {
    return n
  }
  return fib(n-1) + fib(n-2)
}

func main() {
  start := time.Now()
  result := fib(36)
  elapsed := float64(time.Since(start).Nanoseconds()) / 1e6
  fmt.Printf("{\\"elapsed_ms\\":%.6f,\\"checksum\\":%d}\\n", elapsed, result)
}
`,
    "complex-equations": `package main

import (
  "fmt"
  "math"
  "time"
)

func main() {
  acc := 0.0
  start := time.Now()
  for i := 1; i <= 250000; i++ {
    acc += math.Sin(float64(i)*0.001)*math.Cos(float64(i)*0.0002) + math.Sqrt(float64((i%97)+1))
  }
  elapsed := float64(time.Since(start).Nanoseconds()) / 1e6
  checksum := int64(math.Round(acc * 1000.0))
  fmt.Printf("{\\"elapsed_ms\\":%.6f,\\"checksum\\":%d}\\n", elapsed, checksum)
}
`,
  },
  java: {
    "million-loops": `public class BenchmarkTask {
  public static void main(String[] args) {
    long acc = 0L;
    long start = System.nanoTime();
    for (long i = 0; i < 1_000_000L; i++) {
      acc += (i * 31L + 7L) % 1_000_003L;
    }
    double elapsed = (System.nanoTime() - start) / 1_000_000.0;
    System.out.printf("{\\"elapsed_ms\\":%.6f,\\"checksum\\":%d}%n", elapsed, acc);
  }
}
`,
    "fibonacci-36": `public class BenchmarkTask {
  static long fib(long n) {
    if (n < 2) return n;
    return fib(n - 1) + fib(n - 2);
  }

  public static void main(String[] args) {
    long start = System.nanoTime();
    long result = fib(36);
    double elapsed = (System.nanoTime() - start) / 1_000_000.0;
    System.out.printf("{\\"elapsed_ms\\":%.6f,\\"checksum\\":%d}%n", elapsed, result);
  }
}
`,
    "complex-equations": `public class BenchmarkTask {
  public static void main(String[] args) {
    double acc = 0.0;
    long start = System.nanoTime();
    for (int i = 1; i <= 250_000; i++) {
      acc += Math.sin(i * 0.001) * Math.cos(i * 0.0002) + Math.sqrt((i % 97) + 1.0);
    }
    double elapsed = (System.nanoTime() - start) / 1_000_000.0;
    long checksum = Math.round(acc * 1000.0);
    System.out.printf("{\\"elapsed_ms\\":%.6f,\\"checksum\\":%d}%n", elapsed, checksum);
  }
}
`,
  },
  kotlin: {
    "million-loops": `fun main() {
    var acc = 0L
    val start = System.nanoTime()
    for (i in 0L until 1_000_000L) {
        acc += (i * 31L + 7L) % 1_000_003L
    }
    val elapsed = (System.nanoTime() - start) / 1_000_000.0
    println(java.lang.String.format(java.util.Locale.US, "{\\"elapsed_ms\\":%.6f,\\"checksum\\":%d}", elapsed, acc))
}
`,
    "fibonacci-36": `fun fib(n: Long): Long {
    if (n < 2) return n
    return fib(n - 1) + fib(n - 2)
}

fun main() {
    val start = System.nanoTime()
    val result = fib(36)
    val elapsed = (System.nanoTime() - start) / 1_000_000.0
    println(java.lang.String.format(java.util.Locale.US, "{\\"elapsed_ms\\":%.6f,\\"checksum\\":%d}", elapsed, result))
}
`,
    "complex-equations": `import kotlin.math.cos
import kotlin.math.roundToLong
import kotlin.math.sin
import kotlin.math.sqrt

fun main() {
    var acc = 0.0
    val start = System.nanoTime()
    for (i in 1..250_000) {
        acc += sin(i * 0.001) * cos(i * 0.0002) + sqrt(((i % 97) + 1).toDouble())
    }
    val elapsed = (System.nanoTime() - start) / 1_000_000.0
    val checksum = (acc * 1000.0).roundToLong()
    println(java.lang.String.format(java.util.Locale.US, "{\\"elapsed_ms\\":%.6f,\\"checksum\\":%d}", elapsed, checksum))
}
`,
  },
  node: {
    "million-loops": `const start = performance.now();
let acc = 0;
for (let i = 0; i < 1_000_000; i += 1) {
  acc += (i * 31 + 7) % 1_000_003;
}
const elapsed = performance.now() - start;
console.log(JSON.stringify({ elapsed_ms: elapsed, checksum: acc }));
`,
    "fibonacci-36": `function fib(n) {
  if (n < 2) return n;
  return fib(n - 1) + fib(n - 2);
}

const start = performance.now();
const result = fib(36);
const elapsed = performance.now() - start;
console.log(JSON.stringify({ elapsed_ms: elapsed, checksum: result }));
`,
    "complex-equations": `const start = performance.now();
let acc = 0;
for (let i = 1; i <= 250_000; i += 1) {
  acc += Math.sin(i * 0.001) * Math.cos(i * 0.0002) + Math.sqrt((i % 97) + 1);
}
const elapsed = performance.now() - start;
console.log(JSON.stringify({ elapsed_ms: elapsed, checksum: Math.round(acc * 1000) }));
`,
  },
  python: {
    "million-loops": `import json
import time

start = time.perf_counter()
acc = 0
for i in range(1_000_000):
    acc += (i * 31 + 7) % 1_000_003
elapsed = (time.perf_counter() - start) * 1000.0
print(json.dumps({"elapsed_ms": elapsed, "checksum": acc}))
`,
    "fibonacci-36": `import json
import time

def fib(n: int) -> int:
    if n < 2:
        return n
    return fib(n - 1) + fib(n - 2)

start = time.perf_counter()
result = fib(36)
elapsed = (time.perf_counter() - start) * 1000.0
print(json.dumps({"elapsed_ms": elapsed, "checksum": result}))
`,
    "complex-equations": `import json
import math
import time

start = time.perf_counter()
acc = 0.0
for i in range(1, 250_001):
    acc += math.sin(i * 0.001) * math.cos(i * 0.0002) + math.sqrt((i % 97) + 1)
elapsed = (time.perf_counter() - start) * 1000.0
print(json.dumps({"elapsed_ms": elapsed, "checksum": round(acc * 1000)}))
`,
  },
  ruby: {
    "million-loops": `require "json"

start = Process.clock_gettime(Process::CLOCK_MONOTONIC)
acc = 0
1_000_000.times do |i|
  acc += (i * 31 + 7) % 1_000_003
end
elapsed = (Process.clock_gettime(Process::CLOCK_MONOTONIC) - start) * 1000.0
puts({ elapsed_ms: elapsed, checksum: acc }.to_json)
`,
    "fibonacci-36": `require "json"

def fib(n)
  return n if n < 2
  fib(n - 1) + fib(n - 2)
end

start = Process.clock_gettime(Process::CLOCK_MONOTONIC)
result = fib(36)
elapsed = (Process.clock_gettime(Process::CLOCK_MONOTONIC) - start) * 1000.0
puts({ elapsed_ms: elapsed, checksum: result }.to_json)
`,
    "complex-equations": `require "json"

start = Process.clock_gettime(Process::CLOCK_MONOTONIC)
acc = 0.0
1.upto(250_000) do |i|
  acc += Math.sin(i * 0.001) * Math.cos(i * 0.0002) + Math.sqrt((i % 97) + 1)
end
elapsed = (Process.clock_gettime(Process::CLOCK_MONOTONIC) - start) * 1000.0
puts({ elapsed_ms: elapsed, checksum: (acc * 1000).round }.to_json)
`,
  },
  perl: {
    "million-loops": `use strict;
use warnings;
use Time::HiRes qw(time);

my $start = time();
my $acc = 0;
for my $i (0 .. 999999) {
  $acc += ($i * 31 + 7) % 1000003;
}
my $elapsed = (time() - $start) * 1000.0;
printf "{\\"elapsed_ms\\":%.6f,\\"checksum\\":%d}\\n", $elapsed, $acc;
`,
    "fibonacci-36": `use strict;
use warnings;
use Time::HiRes qw(time);

sub fib {
  my ($n) = @_;
  return $n if $n < 2;
  return fib($n - 1) + fib($n - 2);
}

my $start = time();
my $result = fib(36);
my $elapsed = (time() - $start) * 1000.0;
printf "{\\"elapsed_ms\\":%.6f,\\"checksum\\":%d}\\n", $elapsed, $result;
`,
    "complex-equations": `use strict;
use warnings;
use Time::HiRes qw(time);

my $start = time();
my $acc = 0.0;
for my $i (1 .. 250000) {
  $acc += sin($i * 0.001) * cos($i * 0.0002) + sqrt(($i % 97) + 1);
}
my $elapsed = (time() - $start) * 1000.0;
my $checksum = int($acc * 1000 + 0.5);
printf "{\\"elapsed_ms\\":%.6f,\\"checksum\\":%d}\\n", $elapsed, $checksum;
`,
  },
  php: {
    "million-loops": `<?php
$start = hrtime(true);
$acc = 0;
for ($i = 0; $i < 1000000; $i++) {
    $acc += ($i * 31 + 7) % 1000003;
}
$elapsed = (hrtime(true) - $start) / 1e6;
echo json_encode(["elapsed_ms" => $elapsed, "checksum" => $acc]), PHP_EOL;
`,
    "fibonacci-36": `<?php
function fib(int $n): int {
    if ($n < 2) {
        return $n;
    }
    return fib($n - 1) + fib($n - 2);
}

$start = hrtime(true);
$result = fib(36);
$elapsed = (hrtime(true) - $start) / 1e6;
echo json_encode(["elapsed_ms" => $elapsed, "checksum" => $result]), PHP_EOL;
`,
    "complex-equations": `<?php
$start = hrtime(true);
$acc = 0.0;
for ($i = 1; $i <= 250000; $i++) {
    $acc += sin($i * 0.001) * cos($i * 0.0002) + sqrt(($i % 97) + 1);
}
$elapsed = (hrtime(true) - $start) / 1e6;
echo json_encode(["elapsed_ms" => $elapsed, "checksum" => (int) round($acc * 1000)]), PHP_EOL;
`,
  },
  lua: {
    "million-loops": `local start = os.clock()
local acc = 0
for i = 0, 999999 do
  acc = acc + ((i * 31 + 7) % 1000003)
end
local elapsed = (os.clock() - start) * 1000.0
print(string.format('{"elapsed_ms":%.6f,"checksum":%d}', elapsed, acc))
`,
    "fibonacci-36": `local function fib(n)
  if n < 2 then
    return n
  end
  return fib(n - 1) + fib(n - 2)
end

local start = os.clock()
local result = fib(36)
local elapsed = (os.clock() - start) * 1000.0
print(string.format('{"elapsed_ms":%.6f,"checksum":%d}', elapsed, result))
`,
    "complex-equations": `local start = os.clock()
local acc = 0.0
for i = 1, 250000 do
  acc = acc + math.sin(i * 0.001) * math.cos(i * 0.0002) + math.sqrt((i % 97) + 1)
end
local elapsed = (os.clock() - start) * 1000.0
print(string.format('{"elapsed_ms":%.6f,"checksum":%d}', elapsed, math.floor(acc * 1000 + 0.5)))
`,
  },
  rust: {
    "million-loops": `use std::time::Instant;

fn main() {
    let mut acc: u64 = 0;
    let start = Instant::now();
    for i in 0_u64..1_000_000_u64 {
        acc += (i * 31 + 7) % 1_000_003;
    }
    let elapsed = start.elapsed().as_secs_f64() * 1000.0;
    println!("{{\\"elapsed_ms\\":{:.6},\\"checksum\\":{}}}", elapsed, acc);
}
`,
    "fibonacci-36": `use std::time::Instant;

fn fib(n: u64) -> u64 {
    if n < 2 {
        return n;
    }
    fib(n - 1) + fib(n - 2)
}

fn main() {
    let start = Instant::now();
    let result = fib(36);
    let elapsed = start.elapsed().as_secs_f64() * 1000.0;
    println!("{{\\"elapsed_ms\\":{:.6},\\"checksum\\":{}}}", elapsed, result);
}
`,
    "complex-equations": `use std::time::Instant;

fn main() {
    let mut acc = 0.0_f64;
    let start = Instant::now();
    for i in 1..=250_000_u64 {
        let x = i as f64;
        acc += (x * 0.001).sin() * (x * 0.0002).cos() + (((i % 97) + 1) as f64).sqrt();
    }
    let elapsed = start.elapsed().as_secs_f64() * 1000.0;
    let checksum = (acc * 1000.0).round() as i64;
    println!("{{\\"elapsed_ms\\":{:.6},\\"checksum\\":{}}}", elapsed, checksum);
}
`,
  },
  csharp: {
    "million-loops": `using System;
using System.Diagnostics;

long acc = 0;
var start = Stopwatch.GetTimestamp();
for (long i = 0; i < 1_000_000L; i++) {
    acc += (i * 31L + 7L) % 1_000_003L;
}
var elapsedMs = (Stopwatch.GetTimestamp() - start) * 1000.0 / Stopwatch.Frequency;
Console.WriteLine($"{{\\"elapsed_ms\\":{elapsedMs:F6},\\"checksum\\":{acc}}}");
`,
    "fibonacci-36": `using System;
using System.Diagnostics;

static long Fib(long n) {
    if (n < 2) {
        return n;
    }
    return Fib(n - 1) + Fib(n - 2);
}

var start = Stopwatch.GetTimestamp();
var result = Fib(36);
var elapsedMs = (Stopwatch.GetTimestamp() - start) * 1000.0 / Stopwatch.Frequency;
Console.WriteLine($"{{\\"elapsed_ms\\":{elapsedMs:F6},\\"checksum\\":{result}}}");
`,
    "complex-equations": `using System;
using System.Diagnostics;

double acc = 0.0;
var start = Stopwatch.GetTimestamp();
for (int i = 1; i <= 250_000; i++) {
    acc += Math.Sin(i * 0.001) * Math.Cos(i * 0.0002) + Math.Sqrt((i % 97) + 1.0);
}
var elapsedMs = (Stopwatch.GetTimestamp() - start) * 1000.0 / Stopwatch.Frequency;
var checksum = (long)Math.Round(acc * 1000.0);
Console.WriteLine($"{{\\"elapsed_ms\\":{elapsedMs:F6},\\"checksum\\":{checksum}}}");
`,
  },
  julia: {
    "million-loops": `function main()
    start = time_ns()
    acc = UInt64(0)
    for i in UInt64(0):UInt64(999999)
        acc += (i * UInt64(31) + UInt64(7)) % UInt64(1000003)
    end
    elapsed = (time_ns() - start) / 1_000_000
    println("{\\"elapsed_ms\\":$(round(elapsed, digits=6)),\\"checksum\\":$(acc)}")
end

main()
`,
    "fibonacci-36": `function fib(n::Int64)
    n < 2 && return n
    return fib(n - 1) + fib(n - 2)
end

function main()
    start = time_ns()
    result = fib(36)
    elapsed = (time_ns() - start) / 1_000_000
    println("{\\"elapsed_ms\\":$(round(elapsed, digits=6)),\\"checksum\\":$(result)}")
end

main()
`,
    "complex-equations": `function main()
    start = time_ns()
    acc = 0.0
    for i in 1:250000
        acc += sin(i * 0.001) * cos(i * 0.0002) + sqrt((i % 97) + 1)
    end
    elapsed = (time_ns() - start) / 1_000_000
    checksum = round(Int64, acc * 1000.0)
    println("{\\"elapsed_ms\\":$(round(elapsed, digits=6)),\\"checksum\\":$(checksum)}")
end

main()
`,
  },
  r: {
    "million-loops": `start <- proc.time()[["elapsed"]]
acc <- 0
for (i in 0:999999) {
  acc <- acc + ((i * 31 + 7) %% 1000003)
}
elapsed <- (proc.time()[["elapsed"]] - start) * 1000.0
checksum <- format(acc, scientific = FALSE, trim = TRUE)
cat(sprintf("{\\"elapsed_ms\\":%.6f,\\"checksum\\":\\"%s\\"}\\n", elapsed, checksum))
`,
    "fibonacci-36": `fib <- function(n) {
  if (n < 2) {
    return(n)
  }
  fib(n - 1) + fib(n - 2)
}

start <- proc.time()[["elapsed"]]
result <- fib(36)
elapsed <- (proc.time()[["elapsed"]] - start) * 1000.0
checksum <- format(result, scientific = FALSE, trim = TRUE)
cat(sprintf("{\\"elapsed_ms\\":%.6f,\\"checksum\\":\\"%s\\"}\\n", elapsed, checksum))
`,
    "complex-equations": `start <- proc.time()[["elapsed"]]
acc <- 0.0
for (i in 1:250000) {
  acc <- acc + sin(i * 0.001) * cos(i * 0.0002) + sqrt((i %% 97) + 1)
}
elapsed <- (proc.time()[["elapsed"]] - start) * 1000.0
checksum <- format(round(acc * 1000.0), scientific = FALSE, trim = TRUE)
cat(sprintf("{\\"elapsed_ms\\":%.6f,\\"checksum\\":\\"%s\\"}\\n", elapsed, checksum))
`,
  },
  fortran: {
    "million-loops": `program benchmark
  implicit none
  integer(kind=8) :: i, acc
  integer(kind=8) :: start_count, end_count, rate
  real(8) :: elapsed

  acc = 0
  call system_clock(start_count, rate)
  do i = 0_8, 999999_8
    acc = acc + mod(i * 31_8 + 7_8, 1000003_8)
  end do
  call system_clock(end_count, rate)
  elapsed = dble(end_count - start_count) * 1000.0d0 / dble(rate)
  write(*,'(A,F12.6,A,I0,A)') '{"elapsed_ms":', elapsed, ',"checksum":', acc, '}'
end program benchmark
`,
    "fibonacci-36": `program benchmark
  implicit none
  integer(kind=8) :: result
  integer(kind=8) :: start_count, end_count, rate
  real(8) :: elapsed

  call system_clock(start_count, rate)
  result = fib(36_8)
  call system_clock(end_count, rate)
  elapsed = dble(end_count - start_count) * 1000.0d0 / dble(rate)
  write(*,'(A,F12.6,A,I0,A)') '{"elapsed_ms":', elapsed, ',"checksum":', result, '}'

contains
  recursive function fib(n) result(value)
    integer(kind=8), intent(in) :: n
    integer(kind=8) :: value
    if (n < 2_8) then
      value = n
    else
      value = fib(n - 1_8) + fib(n - 2_8)
    end if
  end function fib
end program benchmark
`,
    "complex-equations": `program benchmark
  implicit none
  integer :: i
  integer(kind=8) :: start_count, end_count, rate, checksum
  real(8) :: acc, elapsed

  acc = 0.0d0
  call system_clock(start_count, rate)
  do i = 1, 250000
    acc = acc + sin(dble(i) * 0.001d0) * cos(dble(i) * 0.0002d0) + sqrt(dble(mod(i, 97) + 1))
  end do
  call system_clock(end_count, rate)
  elapsed = dble(end_count - start_count) * 1000.0d0 / dble(rate)
  checksum = nint(acc * 1000.0d0, kind=8)
  write(*,'(A,F12.6,A,I0,A)') '{"elapsed_ms":', elapsed, ',"checksum":', checksum, '}'
end program benchmark
`,
  },
  scala: {
    "million-loops": `object BenchmarkTask {
  def main(args: Array[String]): Unit = {
    var acc = 0L
    val start = System.nanoTime()
    var i = 0L
    while (i < 1000000L) {
      acc += (i * 31L + 7L) % 1000003L
      i += 1
    }
    val elapsed = (System.nanoTime() - start) / 1000000.0
    println("{\\"elapsed_ms\\":%.6f,\\"checksum\\":%d}".format(elapsed, acc))
  }
}
`,
    "fibonacci-36": `object BenchmarkTask {
  def fib(n: Long): Long =
    if (n < 2) n else fib(n - 1) + fib(n - 2)

  def main(args: Array[String]): Unit = {
    val start = System.nanoTime()
    val result = fib(36)
    val elapsed = (System.nanoTime() - start) / 1000000.0
    println("{\\"elapsed_ms\\":%.6f,\\"checksum\\":%d}".format(elapsed, result))
  }
}
`,
    "complex-equations": `object BenchmarkTask {
  def main(args: Array[String]): Unit = {
    var acc = 0.0
    val start = System.nanoTime()
    var i = 1
    while (i <= 250000) {
      acc += math.sin(i * 0.001) * math.cos(i * 0.0002) + math.sqrt((i % 97) + 1.0)
      i += 1
    }
    val elapsed = (System.nanoTime() - start) / 1000000.0
    val checksum = math.round(acc * 1000.0)
    println("{\\"elapsed_ms\\":%.6f,\\"checksum\\":%d}".format(elapsed, checksum))
  }
}
`,
  },
  zig: {
    "million-loops": `const std = @import("std");
const c = @cImport({
    @cInclude("time.h");
});

pub fn main() !void {
    var acc: u64 = 0;
    var start: c.timespec = undefined;
    var end: c.timespec = undefined;
    _ = c.clock_gettime(c.CLOCK_MONOTONIC, &start);
    var i: u64 = 0;
    while (i < 1_000_000) : (i += 1) {
        acc += (i * 31 + 7) % 1_000_003;
    }
    _ = c.clock_gettime(c.CLOCK_MONOTONIC, &end);
    const elapsed_ms =
        (@as(f64, @floatFromInt(end.tv_sec - start.tv_sec)) * 1000.0) +
        (@as(f64, @floatFromInt(end.tv_nsec - start.tv_nsec)) / 1_000_000.0);
    std.debug.print("{{\\"elapsed_ms\\":{d:.6},\\"checksum\\":{d}}}\\n", .{ elapsed_ms, acc });
}
`,
    "fibonacci-36": `const std = @import("std");
const c = @cImport({
    @cInclude("time.h");
});

fn fib(n: u64) u64 {
    if (n < 2) return n;
    return fib(n - 1) + fib(n - 2);
}

pub fn main() !void {
    var start: c.timespec = undefined;
    var end: c.timespec = undefined;
    _ = c.clock_gettime(c.CLOCK_MONOTONIC, &start);
    const result = fib(36);
    _ = c.clock_gettime(c.CLOCK_MONOTONIC, &end);
    const elapsed_ms =
        (@as(f64, @floatFromInt(end.tv_sec - start.tv_sec)) * 1000.0) +
        (@as(f64, @floatFromInt(end.tv_nsec - start.tv_nsec)) / 1_000_000.0);
    std.debug.print("{{\\"elapsed_ms\\":{d:.6},\\"checksum\\":{d}}}\\n", .{ elapsed_ms, result });
}
`,
    "complex-equations": `const std = @import("std");
const c = @cImport({
    @cInclude("time.h");
});

pub fn main() !void {
    var acc: f64 = 0.0;
    var start: c.timespec = undefined;
    var end: c.timespec = undefined;
    _ = c.clock_gettime(c.CLOCK_MONOTONIC, &start);
    var i: u64 = 1;
    while (i <= 250_000) : (i += 1) {
        const x = @as(f64, @floatFromInt(i));
        acc += @sin(x * 0.001) * @cos(x * 0.0002) + @sqrt(@as(f64, @floatFromInt((i % 97) + 1)));
    }
    _ = c.clock_gettime(c.CLOCK_MONOTONIC, &end);
    const elapsed_ms =
        (@as(f64, @floatFromInt(end.tv_sec - start.tv_sec)) * 1000.0) +
        (@as(f64, @floatFromInt(end.tv_nsec - start.tv_nsec)) / 1_000_000.0);
    const checksum = @as(i64, @intFromFloat(@round(acc * 1000.0)));
    std.debug.print("{{\\"elapsed_ms\\":{d:.6},\\"checksum\\":{d}}}\\n", .{ elapsed_ms, checksum });
}
`,
  },
};

Object.assign(benchmarkTemplates.c, {
  "array-weighted-sum": `#include <stdint.h>
#include <stdio.h>
#include <time.h>

static double elapsed_ms(struct timespec start, struct timespec end) {
  return (double)(end.tv_sec - start.tv_sec) * 1000.0 +
         (double)(end.tv_nsec - start.tv_nsec) / 1000000.0;
}

int main(void) {
  uint64_t acc = 0;
  struct timespec start, end;
  clock_gettime(CLOCK_MONOTONIC, &start);
  for (uint64_t i = 0; i < 200000ULL; ++i) {
    uint64_t value = (i * 73ULL + 19ULL) % 1009ULL;
    acc += value * ((i % 17ULL) + 1ULL);
  }
  clock_gettime(CLOCK_MONOTONIC, &end);
  printf("{\\"elapsed_ms\\":%.6f,\\"checksum\\":%llu}\\n", elapsed_ms(start, end), acc);
  return 0;
}
`,
  "prime-sieve-200k": `#include <stdint.h>
#include <stdio.h>
#include <string.h>
#include <time.h>

static double elapsed_ms(struct timespec start, struct timespec end) {
  return (double)(end.tv_sec - start.tv_sec) * 1000.0 +
         (double)(end.tv_nsec - start.tv_nsec) / 1000000.0;
}

int main(void) {
  char sieve[200001];
  uint64_t acc = 0;
  struct timespec start, end;
  memset(sieve, 1, sizeof(sieve));
  sieve[0] = 0;
  sieve[1] = 0;
  clock_gettime(CLOCK_MONOTONIC, &start);
  for (int p = 2; p * p <= 200000; ++p) {
    if (sieve[p]) {
      for (int multiple = p * p; multiple <= 200000; multiple += p) {
        sieve[multiple] = 0;
      }
    }
  }
  for (int i = 2; i <= 200000; ++i) {
    if (sieve[i]) acc += (uint64_t)i;
  }
  clock_gettime(CLOCK_MONOTONIC, &end);
  printf("{\\"elapsed_ms\\":%.6f,\\"checksum\\":%llu}\\n", elapsed_ms(start, end), acc);
  return 0;
}
`,
  "gcd-batch": `#include <stdint.h>
#include <stdio.h>
#include <time.h>

static uint64_t gcd64(uint64_t a, uint64_t b) {
  while (b != 0) {
    uint64_t next = a % b;
    a = b;
    b = next;
  }
  return a;
}

static double elapsed_ms(struct timespec start, struct timespec end) {
  return (double)(end.tv_sec - start.tv_sec) * 1000.0 +
         (double)(end.tv_nsec - start.tv_nsec) / 1000000.0;
}

int main(void) {
  uint64_t acc = 0;
  struct timespec start, end;
  clock_gettime(CLOCK_MONOTONIC, &start);
  for (uint64_t i = 1; i <= 200000ULL; ++i) {
    acc += gcd64(i * 91ULL + 17ULL, i * 37ULL + 11ULL);
  }
  clock_gettime(CLOCK_MONOTONIC, &end);
  printf("{\\"elapsed_ms\\":%.6f,\\"checksum\\":%llu}\\n", elapsed_ms(start, end), acc);
  return 0;
}
`,
  "matrix-48": `#include <math.h>
#include <stdint.h>
#include <stdio.h>
#include <time.h>

static double elapsed_ms(struct timespec start, struct timespec end) {
  return (double)(end.tv_sec - start.tv_sec) * 1000.0 +
         (double)(end.tv_nsec - start.tv_nsec) / 1000000.0;
}

int main(void) {
  double acc = 0.0;
  struct timespec start, end;
  clock_gettime(CLOCK_MONOTONIC, &start);
  for (int i = 0; i < 48; ++i) {
    for (int j = 0; j < 48; ++j) {
      double sum = 0.0;
      for (int k = 0; k < 48; ++k) {
        double a = (double)(((i * 17 + k * 13) % 29) + 1) / 10.0;
        double b = (double)(((k * 11 + j * 7) % 31) + 1) / 11.0;
        sum += a * b;
      }
      acc += sum * (double)(((i + j) % 5) + 1);
    }
  }
  clock_gettime(CLOCK_MONOTONIC, &end);
  printf("{\\"elapsed_ms\\":%.6f,\\"checksum\\":%lld}\\n", elapsed_ms(start, end), llround(acc * 1000.0));
  return 0;
}
`,
  "dot-product": `#include <math.h>
#include <stdint.h>
#include <stdio.h>
#include <time.h>

static double elapsed_ms(struct timespec start, struct timespec end) {
  return (double)(end.tv_sec - start.tv_sec) * 1000.0 +
         (double)(end.tv_nsec - start.tv_nsec) / 1000000.0;
}

int main(void) {
  double acc = 0.0;
  struct timespec start, end;
  clock_gettime(CLOCK_MONOTONIC, &start);
  for (int i = 0; i < 300000; ++i) {
    double left = (double)((i % 97) + 1) * 0.25;
    double right = (double)(((i * 7) % 89) + 1) * 0.5;
    acc += left * right;
  }
  clock_gettime(CLOCK_MONOTONIC, &end);
  printf("{\\"elapsed_ms\\":%.6f,\\"checksum\\":%lld}\\n", elapsed_ms(start, end), llround(acc * 1000.0));
  return 0;
}
`,
  "collatz-50k": `#include <stdint.h>
#include <stdio.h>
#include <time.h>

static uint64_t collatz_steps(uint64_t value) {
  uint64_t steps = 0;
  while (value != 1ULL) {
    if ((value % 2ULL) == 0ULL) value /= 2ULL;
    else value = value * 3ULL + 1ULL;
    steps += 1ULL;
  }
  return steps;
}

static double elapsed_ms(struct timespec start, struct timespec end) {
  return (double)(end.tv_sec - start.tv_sec) * 1000.0 +
         (double)(end.tv_nsec - start.tv_nsec) / 1000000.0;
}

int main(void) {
  uint64_t acc = 0;
  struct timespec start, end;
  clock_gettime(CLOCK_MONOTONIC, &start);
  for (uint64_t i = 1; i <= 50000ULL; ++i) {
    acc += collatz_steps(i * 19ULL + 27ULL);
  }
  clock_gettime(CLOCK_MONOTONIC, &end);
  printf("{\\"elapsed_ms\\":%.6f,\\"checksum\\":%llu}\\n", elapsed_ms(start, end), acc);
  return 0;
}
`,
  "branchy-arithmetic": `#include <stdint.h>
#include <stdio.h>
#include <time.h>

static double elapsed_ms(struct timespec start, struct timespec end) {
  return (double)(end.tv_sec - start.tv_sec) * 1000.0 +
         (double)(end.tv_nsec - start.tv_nsec) / 1000000.0;
}

int main(void) {
  uint64_t acc = 0;
  struct timespec start, end;
  clock_gettime(CLOCK_MONOTONIC, &start);
  for (uint64_t i = 0; i < 1000000ULL; ++i) {
    switch (i % 5ULL) {
      case 0ULL: acc += i / 5ULL + 11ULL; break;
      case 1ULL: acc += i * 3ULL + 7ULL; break;
      case 2ULL: acc += (i * 17ULL + 19ULL) % 1009ULL; break;
      case 3ULL: acc += (i * i) % 1231ULL; break;
      default: acc += (i % 97ULL) * 13ULL; break;
    }
  }
  clock_gettime(CLOCK_MONOTONIC, &end);
  printf("{\\"elapsed_ms\\":%.6f,\\"checksum\\":%llu}\\n", elapsed_ms(start, end), acc);
  return 0;
}
`,
});

Object.assign(benchmarkTemplates.cpp, {
  "array-weighted-sum": `#include <chrono>
#include <cstdint>
#include <iostream>

int main() {
  std::uint64_t acc = 0;
  const auto start = std::chrono::steady_clock::now();
  for (std::uint64_t i = 0; i < 200000ULL; ++i) {
    const auto value = (i * 73ULL + 19ULL) % 1009ULL;
    acc += value * ((i % 17ULL) + 1ULL);
  }
  const auto elapsed = std::chrono::duration<double, std::milli>(std::chrono::steady_clock::now() - start).count();
  std::cout << "{\\"elapsed_ms\\":" << elapsed << ",\\"checksum\\":" << acc << "}\\n";
  return 0;
}
`,
  "prime-sieve-200k": `#include <chrono>
#include <cstdint>
#include <iostream>
#include <vector>

int main() {
  std::vector<int> sieve(200001, 1);
  std::uint64_t acc = 0;
  sieve[0] = 0;
  sieve[1] = 0;
  const auto start = std::chrono::steady_clock::now();
  for (int p = 2; p * p <= 200000; ++p) {
    if (sieve[p]) {
      for (int multiple = p * p; multiple <= 200000; multiple += p) sieve[multiple] = 0;
    }
  }
  for (int i = 2; i <= 200000; ++i) if (sieve[i]) acc += static_cast<std::uint64_t>(i);
  const auto elapsed = std::chrono::duration<double, std::milli>(std::chrono::steady_clock::now() - start).count();
  std::cout << "{\\"elapsed_ms\\":" << elapsed << ",\\"checksum\\":" << acc << "}\\n";
  return 0;
}
`,
  "gcd-batch": `#include <chrono>
#include <cstdint>
#include <iostream>

static std::uint64_t gcd64(std::uint64_t a, std::uint64_t b) {
  while (b != 0) {
    const auto next = a % b;
    a = b;
    b = next;
  }
  return a;
}

int main() {
  std::uint64_t acc = 0;
  const auto start = std::chrono::steady_clock::now();
  for (std::uint64_t i = 1; i <= 200000ULL; ++i) acc += gcd64(i * 91ULL + 17ULL, i * 37ULL + 11ULL);
  const auto elapsed = std::chrono::duration<double, std::milli>(std::chrono::steady_clock::now() - start).count();
  std::cout << "{\\"elapsed_ms\\":" << elapsed << ",\\"checksum\\":" << acc << "}\\n";
  return 0;
}
`,
  "matrix-48": `#include <chrono>
#include <cmath>
#include <cstdint>
#include <iostream>

int main() {
  double acc = 0.0;
  const auto start = std::chrono::steady_clock::now();
  for (int i = 0; i < 48; ++i) {
    for (int j = 0; j < 48; ++j) {
      double sum = 0.0;
      for (int k = 0; k < 48; ++k) {
        const double a = static_cast<double>(((i * 17 + k * 13) % 29) + 1) / 10.0;
        const double b = static_cast<double>(((k * 11 + j * 7) % 31) + 1) / 11.0;
        sum += a * b;
      }
      acc += sum * static_cast<double>(((i + j) % 5) + 1);
    }
  }
  const auto elapsed = std::chrono::duration<double, std::milli>(std::chrono::steady_clock::now() - start).count();
  std::cout << "{\\"elapsed_ms\\":" << elapsed << ",\\"checksum\\":" << std::llround(acc * 1000.0) << "}\\n";
  return 0;
}
`,
  "dot-product": `#include <chrono>
#include <cmath>
#include <cstdint>
#include <iostream>

int main() {
  double acc = 0.0;
  const auto start = std::chrono::steady_clock::now();
  for (int i = 0; i < 300000; ++i) {
    const double left = static_cast<double>((i % 97) + 1) * 0.25;
    const double right = static_cast<double>(((i * 7) % 89) + 1) * 0.5;
    acc += left * right;
  }
  const auto elapsed = std::chrono::duration<double, std::milli>(std::chrono::steady_clock::now() - start).count();
  std::cout << "{\\"elapsed_ms\\":" << elapsed << ",\\"checksum\\":" << std::llround(acc * 1000.0) << "}\\n";
  return 0;
}
`,
  "collatz-50k": `#include <chrono>
#include <cstdint>
#include <iostream>

static std::uint64_t collatz_steps(std::uint64_t value) {
  std::uint64_t steps = 0;
  while (value != 1ULL) {
    value = (value % 2ULL == 0ULL) ? (value / 2ULL) : (value * 3ULL + 1ULL);
    steps += 1ULL;
  }
  return steps;
}

int main() {
  std::uint64_t acc = 0;
  const auto start = std::chrono::steady_clock::now();
  for (std::uint64_t i = 1; i <= 50000ULL; ++i) acc += collatz_steps(i * 19ULL + 27ULL);
  const auto elapsed = std::chrono::duration<double, std::milli>(std::chrono::steady_clock::now() - start).count();
  std::cout << "{\\"elapsed_ms\\":" << elapsed << ",\\"checksum\\":" << acc << "}\\n";
  return 0;
}
`,
  "branchy-arithmetic": `#include <chrono>
#include <cstdint>
#include <iostream>

int main() {
  std::uint64_t acc = 0;
  const auto start = std::chrono::steady_clock::now();
  for (std::uint64_t i = 0; i < 1000000ULL; ++i) {
    switch (i % 5ULL) {
      case 0ULL: acc += i / 5ULL + 11ULL; break;
      case 1ULL: acc += i * 3ULL + 7ULL; break;
      case 2ULL: acc += (i * 17ULL + 19ULL) % 1009ULL; break;
      case 3ULL: acc += (i * i) % 1231ULL; break;
      default: acc += (i % 97ULL) * 13ULL; break;
    }
  }
  const auto elapsed = std::chrono::duration<double, std::milli>(std::chrono::steady_clock::now() - start).count();
  std::cout << "{\\"elapsed_ms\\":" << elapsed << ",\\"checksum\\":" << acc << "}\\n";
  return 0;
}
`,
});

Object.assign(benchmarkTemplates.go, {
  "array-weighted-sum": `package main

import (
  "fmt"
  "time"
)

func main() {
  var acc uint64 = 0
  start := time.Now()
  for i := uint64(0); i < 200000; i++ {
    value := (i*73 + 19) % 1009
    acc += value * ((i % 17) + 1)
  }
  elapsed := float64(time.Since(start).Nanoseconds()) / 1e6
  fmt.Printf("{\\"elapsed_ms\\":%.6f,\\"checksum\\":%d}\\n", elapsed, acc)
}
`,
  "prime-sieve-200k": `package main

import (
  "fmt"
  "time"
)

func main() {
  sieve := make([]bool, 200001)
  for i := range sieve {
    sieve[i] = true
  }
  sieve[0] = false
  sieve[1] = false
  var acc uint64 = 0
  start := time.Now()
  for p := 2; p*p <= 200000; p++ {
    if sieve[p] {
      for multiple := p * p; multiple <= 200000; multiple += p {
        sieve[multiple] = false
      }
    }
  }
  for i := 2; i <= 200000; i++ {
    if sieve[i] {
      acc += uint64(i)
    }
  }
  elapsed := float64(time.Since(start).Nanoseconds()) / 1e6
  fmt.Printf("{\\"elapsed_ms\\":%.6f,\\"checksum\\":%d}\\n", elapsed, acc)
}
`,
  "gcd-batch": `package main

import (
  "fmt"
  "time"
)

func gcd(a uint64, b uint64) uint64 {
  for b != 0 {
    a, b = b, a%b
  }
  return a
}

func main() {
  var acc uint64 = 0
  start := time.Now()
  for i := uint64(1); i <= 200000; i++ {
    acc += gcd(i*91+17, i*37+11)
  }
  elapsed := float64(time.Since(start).Nanoseconds()) / 1e6
  fmt.Printf("{\\"elapsed_ms\\":%.6f,\\"checksum\\":%d}\\n", elapsed, acc)
}
`,
  "matrix-48": `package main

import (
  "fmt"
  "math"
  "time"
)

func main() {
  acc := 0.0
  start := time.Now()
  for i := 0; i < 48; i++ {
    for j := 0; j < 48; j++ {
      sum := 0.0
      for k := 0; k < 48; k++ {
        a := float64(((i*17 + k*13) % 29) + 1) / 10.0
        b := float64(((k*11 + j*7) % 31) + 1) / 11.0
        sum += a * b
      }
      acc += sum * float64(((i+j)%5)+1)
    }
  }
  elapsed := float64(time.Since(start).Nanoseconds()) / 1e6
  fmt.Printf("{\\"elapsed_ms\\":%.6f,\\"checksum\\":%d}\\n", elapsed, int64(math.Round(acc*1000.0)))
}
`,
  "dot-product": `package main

import (
  "fmt"
  "math"
  "time"
)

func main() {
  acc := 0.0
  start := time.Now()
  for i := 0; i < 300000; i++ {
    left := float64((i%97)+1) * 0.25
    right := float64(((i*7)%89)+1) * 0.5
    acc += left * right
  }
  elapsed := float64(time.Since(start).Nanoseconds()) / 1e6
  fmt.Printf("{\\"elapsed_ms\\":%.6f,\\"checksum\\":%d}\\n", elapsed, int64(math.Round(acc*1000.0)))
}
`,
  "collatz-50k": `package main

import (
  "fmt"
  "time"
)

func collatzSteps(value uint64) uint64 {
  var steps uint64 = 0
  for value != 1 {
    if value%2 == 0 {
      value /= 2
    } else {
      value = value*3 + 1
    }
    steps++
  }
  return steps
}

func main() {
  var acc uint64 = 0
  start := time.Now()
  for i := uint64(1); i <= 50000; i++ {
    acc += collatzSteps(i*19 + 27)
  }
  elapsed := float64(time.Since(start).Nanoseconds()) / 1e6
  fmt.Printf("{\\"elapsed_ms\\":%.6f,\\"checksum\\":%d}\\n", elapsed, acc)
}
`,
  "branchy-arithmetic": `package main

import (
  "fmt"
  "time"
)

func main() {
  var acc uint64 = 0
  start := time.Now()
  for i := uint64(0); i < 1000000; i++ {
    switch i % 5 {
    case 0:
      acc += i/5 + 11
    case 1:
      acc += i*3 + 7
    case 2:
      acc += (i*17 + 19) % 1009
    case 3:
      acc += (i * i) % 1231
    default:
      acc += (i % 97) * 13
    }
  }
  elapsed := float64(time.Since(start).Nanoseconds()) / 1e6
  fmt.Printf("{\\"elapsed_ms\\":%.6f,\\"checksum\\":%d}\\n", elapsed, acc)
}
`,
});

Object.assign(benchmarkTemplates.java, {
  "array-weighted-sum": `public class BenchmarkTask {
  public static void main(String[] args) {
    long acc = 0L;
    long start = System.nanoTime();
    for (long i = 0; i < 200_000L; i++) {
      long value = (i * 73L + 19L) % 1009L;
      acc += value * ((i % 17L) + 1L);
    }
    double elapsed = (System.nanoTime() - start) / 1_000_000.0;
    System.out.printf("{\\"elapsed_ms\\":%.6f,\\"checksum\\":%d}%n", elapsed, acc);
  }
}
`,
  "prime-sieve-200k": `public class BenchmarkTask {
  public static void main(String[] args) {
    boolean[] sieve = new boolean[200_001];
    java.util.Arrays.fill(sieve, true);
    sieve[0] = false;
    sieve[1] = false;
    long acc = 0L;
    long start = System.nanoTime();
    for (int p = 2; p * p <= 200_000; p++) {
      if (sieve[p]) {
        for (int multiple = p * p; multiple <= 200_000; multiple += p) sieve[multiple] = false;
      }
    }
    for (int i = 2; i <= 200_000; i++) if (sieve[i]) acc += i;
    double elapsed = (System.nanoTime() - start) / 1_000_000.0;
    System.out.printf("{\\"elapsed_ms\\":%.6f,\\"checksum\\":%d}%n", elapsed, acc);
  }
}
`,
  "gcd-batch": `public class BenchmarkTask {
  static long gcd(long a, long b) {
    while (b != 0) {
      long next = a % b;
      a = b;
      b = next;
    }
    return a;
  }

  public static void main(String[] args) {
    long acc = 0L;
    long start = System.nanoTime();
    for (long i = 1; i <= 200_000L; i++) acc += gcd(i * 91L + 17L, i * 37L + 11L);
    double elapsed = (System.nanoTime() - start) / 1_000_000.0;
    System.out.printf("{\\"elapsed_ms\\":%.6f,\\"checksum\\":%d}%n", elapsed, acc);
  }
}
`,
  "matrix-48": `public class BenchmarkTask {
  public static void main(String[] args) {
    double acc = 0.0;
    long start = System.nanoTime();
    for (int i = 0; i < 48; i++) {
      for (int j = 0; j < 48; j++) {
        double sum = 0.0;
        for (int k = 0; k < 48; k++) {
          double a = (((i * 17 + k * 13) % 29) + 1) / 10.0;
          double b = (((k * 11 + j * 7) % 31) + 1) / 11.0;
          sum += a * b;
        }
        acc += sum * (((i + j) % 5) + 1.0);
      }
    }
    double elapsed = (System.nanoTime() - start) / 1_000_000.0;
    System.out.printf("{\\"elapsed_ms\\":%.6f,\\"checksum\\":%d}%n", elapsed, Math.round(acc * 1000.0));
  }
}
`,
  "dot-product": `public class BenchmarkTask {
  public static void main(String[] args) {
    double acc = 0.0;
    long start = System.nanoTime();
    for (int i = 0; i < 300_000; i++) {
      double left = ((i % 97) + 1) * 0.25;
      double right = (((i * 7) % 89) + 1) * 0.5;
      acc += left * right;
    }
    double elapsed = (System.nanoTime() - start) / 1_000_000.0;
    System.out.printf("{\\"elapsed_ms\\":%.6f,\\"checksum\\":%d}%n", elapsed, Math.round(acc * 1000.0));
  }
}
`,
  "collatz-50k": `public class BenchmarkTask {
  static long collatzSteps(long value) {
    long steps = 0L;
    while (value != 1L) {
      value = (value % 2L == 0L) ? (value / 2L) : (value * 3L + 1L);
      steps += 1L;
    }
    return steps;
  }

  public static void main(String[] args) {
    long acc = 0L;
    long start = System.nanoTime();
    for (long i = 1; i <= 50_000L; i++) acc += collatzSteps(i * 19L + 27L);
    double elapsed = (System.nanoTime() - start) / 1_000_000.0;
    System.out.printf("{\\"elapsed_ms\\":%.6f,\\"checksum\\":%d}%n", elapsed, acc);
  }
}
`,
  "branchy-arithmetic": `public class BenchmarkTask {
  public static void main(String[] args) {
    long acc = 0L;
    long start = System.nanoTime();
    for (long i = 0; i < 1_000_000L; i++) {
      switch ((int) (i % 5L)) {
        case 0 -> acc += i / 5L + 11L;
        case 1 -> acc += i * 3L + 7L;
        case 2 -> acc += (i * 17L + 19L) % 1009L;
        case 3 -> acc += (i * i) % 1231L;
        default -> acc += (i % 97L) * 13L;
      }
    }
    double elapsed = (System.nanoTime() - start) / 1_000_000.0;
    System.out.printf("{\\"elapsed_ms\\":%.6f,\\"checksum\\":%d}%n", elapsed, acc);
  }
}
`,
});

Object.assign(benchmarkTemplates.node, {
  "array-weighted-sum": `const start = performance.now();
let acc = 0;
for (let i = 0; i < 200_000; i += 1) {
  const value = (i * 73 + 19) % 1009;
  acc += value * ((i % 17) + 1);
}
console.log(JSON.stringify({ elapsed_ms: performance.now() - start, checksum: acc }));
`,
  "prime-sieve-200k": `const sieve = new Array(200_001).fill(true);
sieve[0] = false;
sieve[1] = false;
let acc = 0;
const start = performance.now();
for (let p = 2; p * p <= 200_000; p += 1) {
  if (sieve[p]) {
    for (let multiple = p * p; multiple <= 200_000; multiple += p) sieve[multiple] = false;
  }
}
for (let i = 2; i <= 200_000; i += 1) if (sieve[i]) acc += i;
console.log(JSON.stringify({ elapsed_ms: performance.now() - start, checksum: acc }));
`,
  "gcd-batch": `function gcd(a, b) {
  while (b !== 0) {
    const next = a % b;
    a = b;
    b = next;
  }
  return a;
}

const start = performance.now();
let acc = 0;
for (let i = 1; i <= 200_000; i += 1) acc += gcd(i * 91 + 17, i * 37 + 11);
console.log(JSON.stringify({ elapsed_ms: performance.now() - start, checksum: acc }));
`,
  "matrix-48": `const start = performance.now();
let acc = 0;
for (let i = 0; i < 48; i += 1) {
  for (let j = 0; j < 48; j += 1) {
    let sum = 0;
    for (let k = 0; k < 48; k += 1) {
      const a = (((i * 17 + k * 13) % 29) + 1) / 10;
      const b = (((k * 11 + j * 7) % 31) + 1) / 11;
      sum += a * b;
    }
    acc += sum * (((i + j) % 5) + 1);
  }
}
console.log(JSON.stringify({ elapsed_ms: performance.now() - start, checksum: Math.round(acc * 1000) }));
`,
  "dot-product": `const start = performance.now();
let acc = 0;
for (let i = 0; i < 300_000; i += 1) {
  const left = ((i % 97) + 1) * 0.25;
  const right = (((i * 7) % 89) + 1) * 0.5;
  acc += left * right;
}
console.log(JSON.stringify({ elapsed_ms: performance.now() - start, checksum: Math.round(acc * 1000) }));
`,
  "collatz-50k": `function collatzSteps(value) {
  let steps = 0;
  while (value !== 1) {
    value = value % 2 === 0 ? value / 2 : value * 3 + 1;
    steps += 1;
  }
  return steps;
}

const start = performance.now();
let acc = 0;
for (let i = 1; i <= 50_000; i += 1) acc += collatzSteps(i * 19 + 27);
console.log(JSON.stringify({ elapsed_ms: performance.now() - start, checksum: acc }));
`,
  "branchy-arithmetic": `const start = performance.now();
let acc = 0;
for (let i = 0; i < 1_000_000; i += 1) {
  switch (i % 5) {
    case 0: acc += Math.floor(i / 5) + 11; break;
    case 1: acc += i * 3 + 7; break;
    case 2: acc += (i * 17 + 19) % 1009; break;
    case 3: acc += (i * i) % 1231; break;
    default: acc += (i % 97) * 13; break;
  }
}
console.log(JSON.stringify({ elapsed_ms: performance.now() - start, checksum: acc }));
`,
});

Object.assign(benchmarkTemplates.python, {
  "array-weighted-sum": `import json
import time

start = time.perf_counter()
acc = 0
for i in range(200_000):
    value = (i * 73 + 19) % 1009
    acc += value * ((i % 17) + 1)
print(json.dumps({"elapsed_ms": (time.perf_counter() - start) * 1000.0, "checksum": acc}))
`,
  "prime-sieve-200k": `import json
import time

sieve = [True] * 200_001
sieve[0] = False
sieve[1] = False
start = time.perf_counter()
for p in range(2, int(200_000 ** 0.5) + 1):
    if sieve[p]:
        for multiple in range(p * p, 200_001, p):
            sieve[multiple] = False
acc = sum(index for index, value in enumerate(sieve) if value)
print(json.dumps({"elapsed_ms": (time.perf_counter() - start) * 1000.0, "checksum": acc}))
`,
  "gcd-batch": `import json
import time

def gcd(a: int, b: int) -> int:
    while b != 0:
        a, b = b, a % b
    return a

start = time.perf_counter()
acc = 0
for i in range(1, 200_001):
    acc += gcd(i * 91 + 17, i * 37 + 11)
print(json.dumps({"elapsed_ms": (time.perf_counter() - start) * 1000.0, "checksum": acc}))
`,
  "matrix-48": `import json
import time

start = time.perf_counter()
acc = 0.0
for i in range(48):
    for j in range(48):
        total = 0.0
        for k in range(48):
            a = (((i * 17 + k * 13) % 29) + 1) / 10.0
            b = (((k * 11 + j * 7) % 31) + 1) / 11.0
            total += a * b
        acc += total * (((i + j) % 5) + 1)
print(json.dumps({"elapsed_ms": (time.perf_counter() - start) * 1000.0, "checksum": round(acc * 1000)}))
`,
  "dot-product": `import json
import time

start = time.perf_counter()
acc = 0.0
for i in range(300_000):
    left = ((i % 97) + 1) * 0.25
    right = (((i * 7) % 89) + 1) * 0.5
    acc += left * right
print(json.dumps({"elapsed_ms": (time.perf_counter() - start) * 1000.0, "checksum": round(acc * 1000)}))
`,
  "collatz-50k": `import json
import time

def collatz_steps(value: int) -> int:
    steps = 0
    while value != 1:
        value = value // 2 if value % 2 == 0 else value * 3 + 1
        steps += 1
    return steps

start = time.perf_counter()
acc = 0
for i in range(1, 50_001):
    acc += collatz_steps(i * 19 + 27)
print(json.dumps({"elapsed_ms": (time.perf_counter() - start) * 1000.0, "checksum": acc}))
`,
  "branchy-arithmetic": `import json
import time

start = time.perf_counter()
acc = 0
for i in range(1_000_000):
    branch = i % 5
    if branch == 0:
        acc += i // 5 + 11
    elif branch == 1:
        acc += i * 3 + 7
    elif branch == 2:
        acc += (i * 17 + 19) % 1009
    elif branch == 3:
        acc += (i * i) % 1231
    else:
        acc += (i % 97) * 13
print(json.dumps({"elapsed_ms": (time.perf_counter() - start) * 1000.0, "checksum": acc}))
`,
});

Object.assign(benchmarkTemplates.rust, {
  "array-weighted-sum": `use std::time::Instant;

fn main() {
    let mut acc: u64 = 0;
    let start = Instant::now();
    for i in 0_u64..200_000_u64 {
        let value = (i * 73 + 19) % 1009;
        acc += value * ((i % 17) + 1);
    }
    println!("{{\\"elapsed_ms\\":{:.6},\\"checksum\\":{}}}", start.elapsed().as_secs_f64() * 1000.0, acc);
}
`,
  "prime-sieve-200k": `use std::time::Instant;

fn main() {
    let mut sieve = vec![true; 200_001];
    sieve[0] = false;
    sieve[1] = false;
    let start = Instant::now();
    for p in 2..=447usize {
        if sieve[p] {
            let mut multiple = p * p;
            while multiple <= 200_000 {
                sieve[multiple] = false;
                multiple += p;
            }
        }
    }
    let acc: u64 = sieve.iter().enumerate().filter(|(_, value)| **value).map(|(index, _)| index as u64).sum();
    println!("{{\\"elapsed_ms\\":{:.6},\\"checksum\\":{}}}", start.elapsed().as_secs_f64() * 1000.0, acc);
}
`,
  "gcd-batch": `use std::time::Instant;

fn gcd(mut a: u64, mut b: u64) -> u64 {
    while b != 0 {
        let next = a % b;
        a = b;
        b = next;
    }
    a
}

fn main() {
    let mut acc: u64 = 0;
    let start = Instant::now();
    for i in 1_u64..=200_000_u64 {
        acc += gcd(i * 91 + 17, i * 37 + 11);
    }
    println!("{{\\"elapsed_ms\\":{:.6},\\"checksum\\":{}}}", start.elapsed().as_secs_f64() * 1000.0, acc);
}
`,
  "matrix-48": `use std::time::Instant;

fn main() {
    let mut acc = 0.0_f64;
    let start = Instant::now();
    for i in 0..48_i32 {
        for j in 0..48_i32 {
            let mut sum = 0.0_f64;
            for k in 0..48_i32 {
                let a = (((i * 17 + k * 13) % 29) + 1) as f64 / 10.0;
                let b = (((k * 11 + j * 7) % 31) + 1) as f64 / 11.0;
                sum += a * b;
            }
            acc += sum * (((i + j) % 5) + 1) as f64;
        }
    }
    println!("{{\\"elapsed_ms\\":{:.6},\\"checksum\\":{}}}", start.elapsed().as_secs_f64() * 1000.0, (acc * 1000.0).round() as i64);
}
`,
  "dot-product": `use std::time::Instant;

fn main() {
    let mut acc = 0.0_f64;
    let start = Instant::now();
    for i in 0..300_000_i32 {
        let left = ((i % 97) + 1) as f64 * 0.25;
        let right = (((i * 7) % 89) + 1) as f64 * 0.5;
        acc += left * right;
    }
    println!("{{\\"elapsed_ms\\":{:.6},\\"checksum\\":{}}}", start.elapsed().as_secs_f64() * 1000.0, (acc * 1000.0).round() as i64);
}
`,
  "collatz-50k": `use std::time::Instant;

fn collatz_steps(mut value: u64) -> u64 {
    let mut steps = 0_u64;
    while value != 1 {
        value = if value % 2 == 0 { value / 2 } else { value * 3 + 1 };
        steps += 1;
    }
    steps
}

fn main() {
    let mut acc: u64 = 0;
    let start = Instant::now();
    for i in 1_u64..=50_000_u64 {
        acc += collatz_steps(i * 19 + 27);
    }
    println!("{{\\"elapsed_ms\\":{:.6},\\"checksum\\":{}}}", start.elapsed().as_secs_f64() * 1000.0, acc);
}
`,
  "branchy-arithmetic": `use std::time::Instant;

fn main() {
    let mut acc: u64 = 0;
    let start = Instant::now();
    for i in 0_u64..1_000_000_u64 {
        match i % 5 {
            0 => acc += i / 5 + 11,
            1 => acc += i * 3 + 7,
            2 => acc += (i * 17 + 19) % 1009,
            3 => acc += (i * i) % 1231,
            _ => acc += (i % 97) * 13,
        }
    }
    println!("{{\\"elapsed_ms\\":{:.6},\\"checksum\\":{}}}", start.elapsed().as_secs_f64() * 1000.0, acc);
}
`,
});

Object.assign(benchmarkTemplates.swift, {
  "array-weighted-sum": `import Foundation

var acc: UInt64 = 0
let start = DispatchTime.now().uptimeNanoseconds
for i in UInt64(0)..<200_000 {
    let value = (i * 73 + 19) % 1_009
    acc += value * ((i % 17) + 1)
}
let elapsed = Double(DispatchTime.now().uptimeNanoseconds - start) / 1_000_000.0
print(String(format: "{\\"elapsed_ms\\":%.6f,\\"checksum\\":%llu}", elapsed, acc))
`,
  "prime-sieve-200k": `import Foundation

var sieve = Array(repeating: true, count: 200_001)
sieve[0] = false
sieve[1] = false
let start = DispatchTime.now().uptimeNanoseconds
for p in 2...447 {
    if sieve[p] {
        var multiple = p * p
        while multiple <= 200_000 {
            sieve[multiple] = false
            multiple += p
        }
    }
}
var acc: UInt64 = 0
for i in 2...200_000 where sieve[i] {
    acc += UInt64(i)
}
let elapsed = Double(DispatchTime.now().uptimeNanoseconds - start) / 1_000_000.0
print(String(format: "{\\"elapsed_ms\\":%.6f,\\"checksum\\":%llu}", elapsed, acc))
`,
  "gcd-batch": `import Foundation

func gcd(_ a: UInt64, _ b: UInt64) -> UInt64 {
    var left = a
    var right = b
    while right != 0 {
        let next = left % right
        left = right
        right = next
    }
    return left
}

var acc: UInt64 = 0
let start = DispatchTime.now().uptimeNanoseconds
for i in UInt64(1)...200_000 {
    acc += gcd(i * 91 + 17, i * 37 + 11)
}
let elapsed = Double(DispatchTime.now().uptimeNanoseconds - start) / 1_000_000.0
print(String(format: "{\\"elapsed_ms\\":%.6f,\\"checksum\\":%llu}", elapsed, acc))
`,
  "matrix-48": `import Foundation

var acc = 0.0
let start = DispatchTime.now().uptimeNanoseconds
for i in 0..<48 {
    for j in 0..<48 {
        var sum = 0.0
        for k in 0..<48 {
            let a = Double(((i * 17 + k * 13) % 29) + 1) / 10.0
            let b = Double(((k * 11 + j * 7) % 31) + 1) / 11.0
            sum += a * b
        }
        acc += sum * Double(((i + j) % 5) + 1)
    }
}
let elapsed = Double(DispatchTime.now().uptimeNanoseconds - start) / 1_000_000.0
print(String(format: "{\\"elapsed_ms\\":%.6f,\\"checksum\\":%lld}", elapsed, Int64((acc * 1000.0).rounded())))
`,
  "dot-product": `import Foundation

var acc = 0.0
let start = DispatchTime.now().uptimeNanoseconds
for i in 0..<300_000 {
    let left = Double((i % 97) + 1) * 0.25
    let right = Double(((i * 7) % 89) + 1) * 0.5
    acc += left * right
}
let elapsed = Double(DispatchTime.now().uptimeNanoseconds - start) / 1_000_000.0
print(String(format: "{\\"elapsed_ms\\":%.6f,\\"checksum\\":%lld}", elapsed, Int64((acc * 1000.0).rounded())))
`,
  "collatz-50k": `import Foundation

func collatzSteps(_ value: UInt64) -> UInt64 {
    var current = value
    var steps: UInt64 = 0
    while current != 1 {
        current = current % 2 == 0 ? current / 2 : current * 3 + 1
        steps += 1
    }
    return steps
}

var acc: UInt64 = 0
let start = DispatchTime.now().uptimeNanoseconds
for i in UInt64(1)...50_000 {
    acc += collatzSteps(i * 19 + 27)
}
let elapsed = Double(DispatchTime.now().uptimeNanoseconds - start) / 1_000_000.0
print(String(format: "{\\"elapsed_ms\\":%.6f,\\"checksum\\":%llu}", elapsed, acc))
`,
  "branchy-arithmetic": `import Foundation

var acc: UInt64 = 0
let start = DispatchTime.now().uptimeNanoseconds
for i in UInt64(0)..<1_000_000 {
    switch i % 5 {
    case 0: acc += i / 5 + 11
    case 1: acc += i * 3 + 7
    case 2: acc += (i * 17 + 19) % 1_009
    case 3: acc += (i * i) % 1_231
    default: acc += (i % 97) * 13
    }
}
let elapsed = Double(DispatchTime.now().uptimeNanoseconds - start) / 1_000_000.0
print(String(format: "{\\"elapsed_ms\\":%.6f,\\"checksum\\":%llu}", elapsed, acc))
`,
});

Object.assign(benchmarkTemplates.kotlin, {
  "array-weighted-sum": `fun main() {
    var acc = 0L
    val start = System.nanoTime()
    for (i in 0L until 200_000L) {
        val value = (i * 73L + 19L) % 1_009L
        acc += value * ((i % 17L) + 1L)
    }
    val elapsed = (System.nanoTime() - start) / 1_000_000.0
    println(java.lang.String.format(java.util.Locale.US, "{\\"elapsed_ms\\":%.6f,\\"checksum\\":%d}", elapsed, acc))
}
`,
  "prime-sieve-200k": `fun main() {
    val sieve = BooleanArray(200_001) { true }
    sieve[0] = false
    sieve[1] = false
    val start = System.nanoTime()
    for (p in 2..447) {
        if (sieve[p]) {
            var multiple = p * p
            while (multiple <= 200_000) {
                sieve[multiple] = false
                multiple += p
            }
        }
    }
    var acc = 0L
    for (i in 2..200_000) if (sieve[i]) acc += i.toLong()
    val elapsed = (System.nanoTime() - start) / 1_000_000.0
    println(java.lang.String.format(java.util.Locale.US, "{\\"elapsed_ms\\":%.6f,\\"checksum\\":%d}", elapsed, acc))
}
`,
  "gcd-batch": `fun gcd(a: Long, b: Long): Long {
    var left = a
    var right = b
    while (right != 0L) {
        val next = left % right
        left = right
        right = next
    }
    return left
}

fun main() {
    var acc = 0L
    val start = System.nanoTime()
    for (i in 1L..200_000L) acc += gcd(i * 91L + 17L, i * 37L + 11L)
    val elapsed = (System.nanoTime() - start) / 1_000_000.0
    println(java.lang.String.format(java.util.Locale.US, "{\\"elapsed_ms\\":%.6f,\\"checksum\\":%d}", elapsed, acc))
}
`,
  "matrix-48": `import kotlin.math.roundToLong

fun main() {
    var acc = 0.0
    val start = System.nanoTime()
    for (i in 0 until 48) {
        for (j in 0 until 48) {
            var sum = 0.0
            for (k in 0 until 48) {
                val a = (((i * 17 + k * 13) % 29) + 1) / 10.0
                val b = (((k * 11 + j * 7) % 31) + 1) / 11.0
                sum += a * b
            }
            acc += sum * (((i + j) % 5) + 1)
        }
    }
    val elapsed = (System.nanoTime() - start) / 1_000_000.0
    println(java.lang.String.format(java.util.Locale.US, "{\\"elapsed_ms\\":%.6f,\\"checksum\\":%d}", elapsed, (acc * 1000.0).roundToLong()))
}
`,
  "dot-product": `import kotlin.math.roundToLong

fun main() {
    var acc = 0.0
    val start = System.nanoTime()
    for (i in 0 until 300_000) {
        val left = ((i % 97) + 1) * 0.25
        val right = (((i * 7) % 89) + 1) * 0.5
        acc += left * right
    }
    val elapsed = (System.nanoTime() - start) / 1_000_000.0
    println(java.lang.String.format(java.util.Locale.US, "{\\"elapsed_ms\\":%.6f,\\"checksum\\":%d}", elapsed, (acc * 1000.0).roundToLong()))
}
`,
  "collatz-50k": `fun collatzSteps(value: Long): Long {
    var current = value
    var steps = 0L
    while (current != 1L) {
        current = if (current % 2L == 0L) current / 2L else current * 3L + 1L
        steps += 1L
    }
    return steps
}

fun main() {
    var acc = 0L
    val start = System.nanoTime()
    for (i in 1L..50_000L) acc += collatzSteps(i * 19L + 27L)
    val elapsed = (System.nanoTime() - start) / 1_000_000.0
    println(java.lang.String.format(java.util.Locale.US, "{\\"elapsed_ms\\":%.6f,\\"checksum\\":%d}", elapsed, acc))
}
`,
  "branchy-arithmetic": `fun main() {
    var acc = 0L
    val start = System.nanoTime()
    for (i in 0L until 1_000_000L) {
        when ((i % 5L).toInt()) {
            0 -> acc += i / 5L + 11L
            1 -> acc += i * 3L + 7L
            2 -> acc += (i * 17L + 19L) % 1_009L
            3 -> acc += (i * i) % 1_231L
            else -> acc += (i % 97L) * 13L
        }
    }
    val elapsed = (System.nanoTime() - start) / 1_000_000.0
    println(java.lang.String.format(java.util.Locale.US, "{\\"elapsed_ms\\":%.6f,\\"checksum\\":%d}", elapsed, acc))
}
`,
});

Object.assign(benchmarkTemplates.csharp, {
  "array-weighted-sum": `using System;
using System.Diagnostics;

long acc = 0;
var start = Stopwatch.GetTimestamp();
for (long i = 0; i < 200_000L; i++) {
    var value = (i * 73L + 19L) % 1_009L;
    acc += value * ((i % 17L) + 1L);
}
var elapsedMs = (Stopwatch.GetTimestamp() - start) * 1000.0 / Stopwatch.Frequency;
Console.WriteLine($"{{\\"elapsed_ms\\":{elapsedMs:F6},\\"checksum\\":{acc}}}");
`,
  "prime-sieve-200k": `using System;
using System.Diagnostics;

var sieve = new bool[200_001];
Array.Fill(sieve, true);
sieve[0] = false;
sieve[1] = false;
var start = Stopwatch.GetTimestamp();
for (int p = 2; p * p <= 200_000; p++) {
    if (sieve[p]) {
        for (int multiple = p * p; multiple <= 200_000; multiple += p) sieve[multiple] = false;
    }
}
long acc = 0;
for (int i = 2; i <= 200_000; i++) if (sieve[i]) acc += i;
var elapsedMs = (Stopwatch.GetTimestamp() - start) * 1000.0 / Stopwatch.Frequency;
Console.WriteLine($"{{\\"elapsed_ms\\":{elapsedMs:F6},\\"checksum\\":{acc}}}");
`,
  "gcd-batch": `using System;
using System.Diagnostics;

static long Gcd(long a, long b) {
    while (b != 0) {
        (a, b) = (b, a % b);
    }
    return a;
}

long acc = 0;
var start = Stopwatch.GetTimestamp();
for (long i = 1; i <= 200_000L; i++) acc += Gcd(i * 91L + 17L, i * 37L + 11L);
var elapsedMs = (Stopwatch.GetTimestamp() - start) * 1000.0 / Stopwatch.Frequency;
Console.WriteLine($"{{\\"elapsed_ms\\":{elapsedMs:F6},\\"checksum\\":{acc}}}");
`,
  "matrix-48": `using System;
using System.Diagnostics;

double acc = 0.0;
var start = Stopwatch.GetTimestamp();
for (int i = 0; i < 48; i++) {
    for (int j = 0; j < 48; j++) {
        double sum = 0.0;
        for (int k = 0; k < 48; k++) {
            double a = (((i * 17 + k * 13) % 29) + 1) / 10.0;
            double b = (((k * 11 + j * 7) % 31) + 1) / 11.0;
            sum += a * b;
        }
        acc += sum * (((i + j) % 5) + 1.0);
    }
}
var elapsedMs = (Stopwatch.GetTimestamp() - start) * 1000.0 / Stopwatch.Frequency;
Console.WriteLine($"{{\\"elapsed_ms\\":{elapsedMs:F6},\\"checksum\\":{Math.Round(acc * 1000.0)}}}");
`,
  "dot-product": `using System;
using System.Diagnostics;

double acc = 0.0;
var start = Stopwatch.GetTimestamp();
for (int i = 0; i < 300_000; i++) {
    double left = ((i % 97) + 1) * 0.25;
    double right = (((i * 7) % 89) + 1) * 0.5;
    acc += left * right;
}
var elapsedMs = (Stopwatch.GetTimestamp() - start) * 1000.0 / Stopwatch.Frequency;
Console.WriteLine($"{{\\"elapsed_ms\\":{elapsedMs:F6},\\"checksum\\":{Math.Round(acc * 1000.0)}}}");
`,
  "collatz-50k": `using System;
using System.Diagnostics;

static long CollatzSteps(long value) {
    long steps = 0;
    while (value != 1L) {
        value = value % 2L == 0L ? value / 2L : value * 3L + 1L;
        steps++;
    }
    return steps;
}

long acc = 0;
var start = Stopwatch.GetTimestamp();
for (long i = 1; i <= 50_000L; i++) acc += CollatzSteps(i * 19L + 27L);
var elapsedMs = (Stopwatch.GetTimestamp() - start) * 1000.0 / Stopwatch.Frequency;
Console.WriteLine($"{{\\"elapsed_ms\\":{elapsedMs:F6},\\"checksum\\":{acc}}}");
`,
  "branchy-arithmetic": `using System;
using System.Diagnostics;

long acc = 0;
var start = Stopwatch.GetTimestamp();
for (long i = 0; i < 1_000_000L; i++) {
    switch (i % 5L) {
        case 0L: acc += i / 5L + 11L; break;
        case 1L: acc += i * 3L + 7L; break;
        case 2L: acc += (i * 17L + 19L) % 1_009L; break;
        case 3L: acc += (i * i) % 1_231L; break;
        default: acc += (i % 97L) * 13L; break;
    }
}
var elapsedMs = (Stopwatch.GetTimestamp() - start) * 1000.0 / Stopwatch.Frequency;
Console.WriteLine($"{{\\"elapsed_ms\\":{elapsedMs:F6},\\"checksum\\":{acc}}}");
`,
});

Object.assign(benchmarkTemplates.objc, {
  "array-weighted-sum": `#import <Foundation/Foundation.h>
#include <stdint.h>
#include <stdio.h>

int main(void) {
  @autoreleasepool {
    uint64_t acc = 0;
    const CFAbsoluteTime start = CFAbsoluteTimeGetCurrent();
    for (uint64_t i = 0; i < 200000ULL; ++i) {
      uint64_t value = (i * 73ULL + 19ULL) % 1009ULL;
      acc += value * ((i % 17ULL) + 1ULL);
    }
    const double elapsed = (CFAbsoluteTimeGetCurrent() - start) * 1000.0;
    printf("{\\"elapsed_ms\\":%.6f,\\"checksum\\":%llu}\\n", elapsed, acc);
  }
  return 0;
}
`,
  "prime-sieve-200k": `#import <Foundation/Foundation.h>
#include <stdint.h>
#include <stdio.h>
#include <string.h>

int main(void) {
  @autoreleasepool {
    char sieve[200001];
    uint64_t acc = 0;
    memset(sieve, 1, sizeof(sieve));
    sieve[0] = 0;
    sieve[1] = 0;
    const CFAbsoluteTime start = CFAbsoluteTimeGetCurrent();
    for (int p = 2; p * p <= 200000; ++p) {
      if (sieve[p]) {
        for (int multiple = p * p; multiple <= 200000; multiple += p) sieve[multiple] = 0;
      }
    }
    for (int i = 2; i <= 200000; ++i) if (sieve[i]) acc += (uint64_t)i;
    const double elapsed = (CFAbsoluteTimeGetCurrent() - start) * 1000.0;
    printf("{\\"elapsed_ms\\":%.6f,\\"checksum\\":%llu}\\n", elapsed, acc);
  }
  return 0;
}
`,
  "gcd-batch": `#import <Foundation/Foundation.h>
#include <stdint.h>
#include <stdio.h>

static uint64_t gcd64(uint64_t a, uint64_t b) {
  while (b != 0ULL) {
    uint64_t next = a % b;
    a = b;
    b = next;
  }
  return a;
}

int main(void) {
  @autoreleasepool {
    uint64_t acc = 0;
    const CFAbsoluteTime start = CFAbsoluteTimeGetCurrent();
    for (uint64_t i = 1; i <= 200000ULL; ++i) acc += gcd64(i * 91ULL + 17ULL, i * 37ULL + 11ULL);
    const double elapsed = (CFAbsoluteTimeGetCurrent() - start) * 1000.0;
    printf("{\\"elapsed_ms\\":%.6f,\\"checksum\\":%llu}\\n", elapsed, acc);
  }
  return 0;
}
`,
  "matrix-48": `#import <Foundation/Foundation.h>
#include <math.h>
#include <stdio.h>

int main(void) {
  @autoreleasepool {
    double acc = 0.0;
    const CFAbsoluteTime start = CFAbsoluteTimeGetCurrent();
    for (int i = 0; i < 48; ++i) {
      for (int j = 0; j < 48; ++j) {
        double sum = 0.0;
        for (int k = 0; k < 48; ++k) {
          double a = (double)(((i * 17 + k * 13) % 29) + 1) / 10.0;
          double b = (double)(((k * 11 + j * 7) % 31) + 1) / 11.0;
          sum += a * b;
        }
        acc += sum * (double)(((i + j) % 5) + 1);
      }
    }
    const double elapsed = (CFAbsoluteTimeGetCurrent() - start) * 1000.0;
    printf("{\\"elapsed_ms\\":%.6f,\\"checksum\\":%lld}\\n", elapsed, llround(acc * 1000.0));
  }
  return 0;
}
`,
  "dot-product": `#import <Foundation/Foundation.h>
#include <math.h>
#include <stdio.h>

int main(void) {
  @autoreleasepool {
    double acc = 0.0;
    const CFAbsoluteTime start = CFAbsoluteTimeGetCurrent();
    for (int i = 0; i < 300000; ++i) {
      double left = (double)((i % 97) + 1) * 0.25;
      double right = (double)(((i * 7) % 89) + 1) * 0.5;
      acc += left * right;
    }
    const double elapsed = (CFAbsoluteTimeGetCurrent() - start) * 1000.0;
    printf("{\\"elapsed_ms\\":%.6f,\\"checksum\\":%lld}\\n", elapsed, llround(acc * 1000.0));
  }
  return 0;
}
`,
  "collatz-50k": `#import <Foundation/Foundation.h>
#include <stdint.h>
#include <stdio.h>

static uint64_t collatz_steps(uint64_t value) {
  uint64_t steps = 0;
  while (value != 1ULL) {
    value = (value % 2ULL == 0ULL) ? (value / 2ULL) : (value * 3ULL + 1ULL);
    steps += 1ULL;
  }
  return steps;
}

int main(void) {
  @autoreleasepool {
    uint64_t acc = 0;
    const CFAbsoluteTime start = CFAbsoluteTimeGetCurrent();
    for (uint64_t i = 1; i <= 50000ULL; ++i) acc += collatz_steps(i * 19ULL + 27ULL);
    const double elapsed = (CFAbsoluteTimeGetCurrent() - start) * 1000.0;
    printf("{\\"elapsed_ms\\":%.6f,\\"checksum\\":%llu}\\n", elapsed, acc);
  }
  return 0;
}
`,
  "branchy-arithmetic": `#import <Foundation/Foundation.h>
#include <stdint.h>
#include <stdio.h>

int main(void) {
  @autoreleasepool {
    uint64_t acc = 0;
    const CFAbsoluteTime start = CFAbsoluteTimeGetCurrent();
    for (uint64_t i = 0; i < 1000000ULL; ++i) {
      switch (i % 5ULL) {
        case 0ULL: acc += i / 5ULL + 11ULL; break;
        case 1ULL: acc += i * 3ULL + 7ULL; break;
        case 2ULL: acc += (i * 17ULL + 19ULL) % 1009ULL; break;
        case 3ULL: acc += (i * i) % 1231ULL; break;
        default: acc += (i % 97ULL) * 13ULL; break;
      }
    }
    const double elapsed = (CFAbsoluteTimeGetCurrent() - start) * 1000.0;
    printf("{\\"elapsed_ms\\":%.6f,\\"checksum\\":%llu}\\n", elapsed, acc);
  }
  return 0;
}
`,
});

Object.assign(benchmarkTemplates.ruby, {
  "array-weighted-sum": `require "json"

start = Process.clock_gettime(Process::CLOCK_MONOTONIC)
acc = 0
200_000.times do |i|
  value = (i * 73 + 19) % 1009
  acc += value * ((i % 17) + 1)
end
elapsed = (Process.clock_gettime(Process::CLOCK_MONOTONIC) - start) * 1000.0
puts({ elapsed_ms: elapsed, checksum: acc }.to_json)
`,
  "prime-sieve-200k": `require "json"

sieve = Array.new(200_001, true)
sieve[0] = false
sieve[1] = false
start = Process.clock_gettime(Process::CLOCK_MONOTONIC)
2.upto(447) do |p|
  if sieve[p]
    multiple = p * p
    while multiple <= 200_000
      sieve[multiple] = false
      multiple += p
    end
  end
end
acc = 0
2.upto(200_000) { |i| acc += i if sieve[i] }
elapsed = (Process.clock_gettime(Process::CLOCK_MONOTONIC) - start) * 1000.0
puts({ elapsed_ms: elapsed, checksum: acc }.to_json)
`,
  "gcd-batch": `require "json"

def gcd(a, b)
  while b != 0
    a, b = b, a % b
  end
  a
end

start = Process.clock_gettime(Process::CLOCK_MONOTONIC)
acc = 0
1.upto(200_000) { |i| acc += gcd(i * 91 + 17, i * 37 + 11) }
elapsed = (Process.clock_gettime(Process::CLOCK_MONOTONIC) - start) * 1000.0
puts({ elapsed_ms: elapsed, checksum: acc }.to_json)
`,
  "matrix-48": `require "json"

start = Process.clock_gettime(Process::CLOCK_MONOTONIC)
acc = 0.0
48.times do |i|
  48.times do |j|
    sum = 0.0
    48.times do |k|
      a = (((i * 17 + k * 13) % 29) + 1) / 10.0
      b = (((k * 11 + j * 7) % 31) + 1) / 11.0
      sum += a * b
    end
    acc += sum * (((i + j) % 5) + 1)
  end
end
elapsed = (Process.clock_gettime(Process::CLOCK_MONOTONIC) - start) * 1000.0
puts({ elapsed_ms: elapsed, checksum: (acc * 1000).round }.to_json)
`,
  "dot-product": `require "json"

start = Process.clock_gettime(Process::CLOCK_MONOTONIC)
acc = 0.0
300_000.times do |i|
  left = ((i % 97) + 1) * 0.25
  right = (((i * 7) % 89) + 1) * 0.5
  acc += left * right
end
elapsed = (Process.clock_gettime(Process::CLOCK_MONOTONIC) - start) * 1000.0
puts({ elapsed_ms: elapsed, checksum: (acc * 1000).round }.to_json)
`,
  "collatz-50k": `require "json"

def collatz_steps(value)
  steps = 0
  while value != 1
    value = value.even? ? (value / 2) : (value * 3 + 1)
    steps += 1
  end
  steps
end

start = Process.clock_gettime(Process::CLOCK_MONOTONIC)
acc = 0
1.upto(50_000) { |i| acc += collatz_steps(i * 19 + 27) }
elapsed = (Process.clock_gettime(Process::CLOCK_MONOTONIC) - start) * 1000.0
puts({ elapsed_ms: elapsed, checksum: acc }.to_json)
`,
  "branchy-arithmetic": `require "json"

start = Process.clock_gettime(Process::CLOCK_MONOTONIC)
acc = 0
1_000_000.times do |i|
  case i % 5
  when 0 then acc += i / 5 + 11
  when 1 then acc += i * 3 + 7
  when 2 then acc += (i * 17 + 19) % 1009
  when 3 then acc += (i * i) % 1231
  else acc += (i % 97) * 13
  end
end
elapsed = (Process.clock_gettime(Process::CLOCK_MONOTONIC) - start) * 1000.0
puts({ elapsed_ms: elapsed, checksum: acc }.to_json)
`,
});

Object.assign(benchmarkTemplates.perl, {
  "array-weighted-sum": `use strict;
use warnings;
use Time::HiRes qw(time);

my $start = time();
my $acc = 0;
for my $i (0 .. 199999) {
  my $value = ($i * 73 + 19) % 1009;
  $acc += $value * (($i % 17) + 1);
}
printf "{\\"elapsed_ms\\":%.6f,\\"checksum\\":%d}\\n", (time() - $start) * 1000.0, $acc;
`,
  "prime-sieve-200k": `use strict;
use warnings;
use Time::HiRes qw(time);

my @sieve = (1) x 200001;
$sieve[0] = 0;
$sieve[1] = 0;
my $start = time();
for my $p (2 .. 447) {
  if ($sieve[$p]) {
    for (my $multiple = $p * $p; $multiple <= 200000; $multiple += $p) {
      $sieve[$multiple] = 0;
    }
  }
}
my $acc = 0;
for my $i (2 .. 200000) {
  $acc += $i if $sieve[$i];
}
printf "{\\"elapsed_ms\\":%.6f,\\"checksum\\":%d}\\n", (time() - $start) * 1000.0, $acc;
`,
  "gcd-batch": `use strict;
use warnings;
use Time::HiRes qw(time);

sub gcd {
  my ($a, $b) = @_;
  while ($b != 0) {
    my $next = $a % $b;
    $a = $b;
    $b = $next;
  }
  return $a;
}

my $start = time();
my $acc = 0;
for my $i (1 .. 200000) {
  $acc += gcd($i * 91 + 17, $i * 37 + 11);
}
printf "{\\"elapsed_ms\\":%.6f,\\"checksum\\":%d}\\n", (time() - $start) * 1000.0, $acc;
`,
  "matrix-48": `use strict;
use warnings;
use Time::HiRes qw(time);

my $start = time();
my $acc = 0.0;
for my $i (0 .. 47) {
  for my $j (0 .. 47) {
    my $sum = 0.0;
    for my $k (0 .. 47) {
      my $a = ((($i * 17 + $k * 13) % 29) + 1) / 10.0;
      my $b = ((($k * 11 + $j * 7) % 31) + 1) / 11.0;
      $sum += $a * $b;
    }
    $acc += $sum * ((($i + $j) % 5) + 1);
  }
}
my $checksum = int($acc * 1000 + 0.5);
printf "{\\"elapsed_ms\\":%.6f,\\"checksum\\":%d}\\n", (time() - $start) * 1000.0, $checksum;
`,
  "dot-product": `use strict;
use warnings;
use Time::HiRes qw(time);

my $start = time();
my $acc = 0.0;
for my $i (0 .. 299999) {
  my $left = (($i % 97) + 1) * 0.25;
  my $right = ((($i * 7) % 89) + 1) * 0.5;
  $acc += $left * $right;
}
my $checksum = int($acc * 1000 + 0.5);
printf "{\\"elapsed_ms\\":%.6f,\\"checksum\\":%d}\\n", (time() - $start) * 1000.0, $checksum;
`,
  "collatz-50k": `use strict;
use warnings;
use Time::HiRes qw(time);

sub collatz_steps {
  my ($value) = @_;
  my $steps = 0;
  while ($value != 1) {
    $value = ($value % 2 == 0) ? ($value / 2) : ($value * 3 + 1);
    $steps += 1;
  }
  return $steps;
}

my $start = time();
my $acc = 0;
for my $i (1 .. 50000) {
  $acc += collatz_steps($i * 19 + 27);
}
printf "{\\"elapsed_ms\\":%.6f,\\"checksum\\":%d}\\n", (time() - $start) * 1000.0, $acc;
`,
  "branchy-arithmetic": `use strict;
use warnings;
use Time::HiRes qw(time);

my $start = time();
my $acc = 0;
for my $i (0 .. 999999) {
  my $branch = $i % 5;
  if ($branch == 0) { $acc += int($i / 5) + 11; }
  elsif ($branch == 1) { $acc += $i * 3 + 7; }
  elsif ($branch == 2) { $acc += ($i * 17 + 19) % 1009; }
  elsif ($branch == 3) { $acc += ($i * $i) % 1231; }
  else { $acc += ($i % 97) * 13; }
}
printf "{\\"elapsed_ms\\":%.6f,\\"checksum\\":%d}\\n", (time() - $start) * 1000.0, $acc;
`,
});

Object.assign(benchmarkTemplates.php, {
  "array-weighted-sum": `<?php
$start = hrtime(true);
$acc = 0;
for ($i = 0; $i < 200000; $i++) {
    $value = ($i * 73 + 19) % 1009;
    $acc += $value * (($i % 17) + 1);
}
echo json_encode(["elapsed_ms" => (hrtime(true) - $start) / 1e6, "checksum" => $acc]), PHP_EOL;
`,
  "prime-sieve-200k": `<?php
$sieve = array_fill(0, 200001, true);
$sieve[0] = false;
$sieve[1] = false;
$start = hrtime(true);
for ($p = 2; $p * $p <= 200000; $p++) {
    if ($sieve[$p]) {
        for ($multiple = $p * $p; $multiple <= 200000; $multiple += $p) {
            $sieve[$multiple] = false;
        }
    }
}
$acc = 0;
for ($i = 2; $i <= 200000; $i++) {
    if ($sieve[$i]) $acc += $i;
}
echo json_encode(["elapsed_ms" => (hrtime(true) - $start) / 1e6, "checksum" => $acc]), PHP_EOL;
`,
  "gcd-batch": `<?php
function gcd_int(int $a, int $b): int {
    while ($b !== 0) {
        [$a, $b] = [$b, $a % $b];
    }
    return $a;
}

$start = hrtime(true);
$acc = 0;
for ($i = 1; $i <= 200000; $i++) {
    $acc += gcd_int($i * 91 + 17, $i * 37 + 11);
}
echo json_encode(["elapsed_ms" => (hrtime(true) - $start) / 1e6, "checksum" => $acc]), PHP_EOL;
`,
  "matrix-48": `<?php
$start = hrtime(true);
$acc = 0.0;
for ($i = 0; $i < 48; $i++) {
    for ($j = 0; $j < 48; $j++) {
        $sum = 0.0;
        for ($k = 0; $k < 48; $k++) {
            $a = ((($i * 17 + $k * 13) % 29) + 1) / 10.0;
            $b = ((($k * 11 + $j * 7) % 31) + 1) / 11.0;
            $sum += $a * $b;
        }
        $acc += $sum * ((($i + $j) % 5) + 1);
    }
}
echo json_encode(["elapsed_ms" => (hrtime(true) - $start) / 1e6, "checksum" => (int) round($acc * 1000)]), PHP_EOL;
`,
  "dot-product": `<?php
$start = hrtime(true);
$acc = 0.0;
for ($i = 0; $i < 300000; $i++) {
    $left = (($i % 97) + 1) * 0.25;
    $right = ((($i * 7) % 89) + 1) * 0.5;
    $acc += $left * $right;
}
echo json_encode(["elapsed_ms" => (hrtime(true) - $start) / 1e6, "checksum" => (int) round($acc * 1000)]), PHP_EOL;
`,
  "collatz-50k": `<?php
function collatz_steps(int $value): int {
    $steps = 0;
    while ($value !== 1) {
        $value = $value % 2 === 0 ? intdiv($value, 2) : ($value * 3 + 1);
        $steps++;
    }
    return $steps;
}

$start = hrtime(true);
$acc = 0;
for ($i = 1; $i <= 50000; $i++) {
    $acc += collatz_steps($i * 19 + 27);
}
echo json_encode(["elapsed_ms" => (hrtime(true) - $start) / 1e6, "checksum" => $acc]), PHP_EOL;
`,
  "branchy-arithmetic": `<?php
$start = hrtime(true);
$acc = 0;
for ($i = 0; $i < 1000000; $i++) {
    switch ($i % 5) {
        case 0: $acc += intdiv($i, 5) + 11; break;
        case 1: $acc += $i * 3 + 7; break;
        case 2: $acc += ($i * 17 + 19) % 1009; break;
        case 3: $acc += ($i * $i) % 1231; break;
        default: $acc += ($i % 97) * 13; break;
    }
}
echo json_encode(["elapsed_ms" => (hrtime(true) - $start) / 1e6, "checksum" => $acc]), PHP_EOL;
`,
});

Object.assign(benchmarkTemplates.lua, {
  "array-weighted-sum": `local start = os.clock()
local acc = 0
for i = 0, 199999 do
  local value = (i * 73 + 19) % 1009
  acc = acc + value * ((i % 17) + 1)
end
print(string.format('{"elapsed_ms":%.6f,"checksum":%d}', (os.clock() - start) * 1000.0, acc))
`,
  "prime-sieve-200k": `local sieve = {}
for i = 0, 200000 do sieve[i] = true end
sieve[0] = false
sieve[1] = false
local start = os.clock()
for p = 2, 447 do
  if sieve[p] then
    local multiple = p * p
    while multiple <= 200000 do
      sieve[multiple] = false
      multiple = multiple + p
    end
  end
end
local acc = 0
for i = 2, 200000 do
  if sieve[i] then acc = acc + i end
end
print(string.format('{"elapsed_ms":%.6f,"checksum":%d}', (os.clock() - start) * 1000.0, acc))
`,
  "gcd-batch": `local function gcd(a, b)
  while b ~= 0 do
    a, b = b, a % b
  end
  return a
end

local start = os.clock()
local acc = 0
for i = 1, 200000 do
  acc = acc + gcd(i * 91 + 17, i * 37 + 11)
end
print(string.format('{"elapsed_ms":%.6f,"checksum":%d}', (os.clock() - start) * 1000.0, acc))
`,
  "matrix-48": `local start = os.clock()
local acc = 0.0
for i = 0, 47 do
  for j = 0, 47 do
    local sum = 0.0
    for k = 0, 47 do
      local a = (((i * 17 + k * 13) % 29) + 1) / 10.0
      local b = (((k * 11 + j * 7) % 31) + 1) / 11.0
      sum = sum + a * b
    end
    acc = acc + sum * (((i + j) % 5) + 1)
  end
end
print(string.format('{"elapsed_ms":%.6f,"checksum":%d}', (os.clock() - start) * 1000.0, math.floor(acc * 1000 + 0.5)))
`,
  "dot-product": `local start = os.clock()
local acc = 0.0
for i = 0, 299999 do
  local left = ((i % 97) + 1) * 0.25
  local right = (((i * 7) % 89) + 1) * 0.5
  acc = acc + left * right
end
print(string.format('{"elapsed_ms":%.6f,"checksum":%d}', (os.clock() - start) * 1000.0, math.floor(acc * 1000 + 0.5)))
`,
  "collatz-50k": `local function collatz_steps(value)
  local steps = 0
  while value ~= 1 do
    value = value % 2 == 0 and (value // 2) or (value * 3 + 1)
    steps = steps + 1
  end
  return steps
end

local start = os.clock()
local acc = 0
for i = 1, 50000 do
  acc = acc + collatz_steps(i * 19 + 27)
end
print(string.format('{"elapsed_ms":%.6f,"checksum":%d}', (os.clock() - start) * 1000.0, acc))
`,
  "branchy-arithmetic": `local start = os.clock()
local acc = 0
for i = 0, 999999 do
  local branch = i % 5
  if branch == 0 then acc = acc + (i // 5) + 11
  elseif branch == 1 then acc = acc + i * 3 + 7
  elseif branch == 2 then acc = acc + ((i * 17 + 19) % 1009)
  elseif branch == 3 then acc = acc + ((i * i) % 1231)
  else acc = acc + ((i % 97) * 13)
  end
end
print(string.format('{"elapsed_ms":%.6f,"checksum":%d}', (os.clock() - start) * 1000.0, acc))
`,
});

Object.assign(benchmarkTemplates.julia, {
  "array-weighted-sum": `function main()
    start = time_ns()
    acc = UInt64(0)
    for i in UInt64(0):UInt64(199999)
        value = (i * UInt64(73) + UInt64(19)) % UInt64(1009)
        acc += value * ((i % UInt64(17)) + UInt64(1))
    end
    elapsed = (time_ns() - start) / 1_000_000
    println("{\\"elapsed_ms\\":$(round(elapsed, digits=6)),\\"checksum\\":$(acc)}")
end

main()
`,
  "prime-sieve-200k": `function main()
    sieve = trues(200001)
    sieve[1] = false
    sieve[2] = false
    start = time_ns()
    for p in 2:447
        if sieve[p + 1]
            multiple = p * p
            while multiple <= 200000
                sieve[multiple + 1] = false
                multiple += p
            end
        end
    end
    acc = UInt64(0)
    for i in 2:200000
        if sieve[i + 1]
            acc += UInt64(i)
        end
    end
    elapsed = (time_ns() - start) / 1_000_000
    println("{\\"elapsed_ms\\":$(round(elapsed, digits=6)),\\"checksum\\":$(acc)}")
end

main()
`,
  "gcd-batch": `function main()
    start = time_ns()
    acc = UInt64(0)
    for i in UInt64(1):UInt64(200000)
        acc += gcd(i * UInt64(91) + UInt64(17), i * UInt64(37) + UInt64(11))
    end
    elapsed = (time_ns() - start) / 1_000_000
    println("{\\"elapsed_ms\\":$(round(elapsed, digits=6)),\\"checksum\\":$(acc)}")
end

main()
`,
  "matrix-48": `function main()
    start = time_ns()
    acc = 0.0
    for i in 0:47
        for j in 0:47
            sum = 0.0
            for k in 0:47
                a = (((i * 17 + k * 13) % 29) + 1) / 10.0
                b = (((k * 11 + j * 7) % 31) + 1) / 11.0
                sum += a * b
            end
            acc += sum * (((i + j) % 5) + 1)
        end
    end
    elapsed = (time_ns() - start) / 1_000_000
    println("{\\"elapsed_ms\\":$(round(elapsed, digits=6)),\\"checksum\\":$(round(Int64, acc * 1000.0))}")
end

main()
`,
  "dot-product": `function main()
    start = time_ns()
    acc = 0.0
    for i in 0:299999
        left = ((i % 97) + 1) * 0.25
        right = (((i * 7) % 89) + 1) * 0.5
        acc += left * right
    end
    elapsed = (time_ns() - start) / 1_000_000
    println("{\\"elapsed_ms\\":$(round(elapsed, digits=6)),\\"checksum\\":$(round(Int64, acc * 1000.0))}")
end

main()
`,
  "collatz-50k": `function collatz_steps(value::Int64)
    steps = Int64(0)
    while value != 1
        value = iseven(value) ? div(value, 2) : value * 3 + 1
        steps += 1
    end
    return steps
end

function main()
    start = time_ns()
    acc = Int64(0)
    for i in 1:50000
        acc += collatz_steps(i * 19 + 27)
    end
    elapsed = (time_ns() - start) / 1_000_000
    println("{\\"elapsed_ms\\":$(round(elapsed, digits=6)),\\"checksum\\":$(acc)}")
end

main()
`,
  "branchy-arithmetic": `function main()
    start = time_ns()
    acc = Int64(0)
    for i in 0:999999
        branch = i % 5
        if branch == 0
            acc += div(i, 5) + 11
        elseif branch == 1
            acc += i * 3 + 7
        elseif branch == 2
            acc += (i * 17 + 19) % 1009
        elseif branch == 3
            acc += (i * i) % 1231
        else
            acc += (i % 97) * 13
        end
    end
    elapsed = (time_ns() - start) / 1_000_000
    println("{\\"elapsed_ms\\":$(round(elapsed, digits=6)),\\"checksum\\":$(acc)}")
end

main()
`,
});

Object.assign(benchmarkTemplates.r, {
  "array-weighted-sum": `start <- proc.time()[["elapsed"]]
acc <- 0
for (i in 0:199999) {
  value <- (i * 73 + 19) %% 1009
  acc <- acc + value * ((i %% 17) + 1)
}
elapsed <- (proc.time()[["elapsed"]] - start) * 1000.0
cat(sprintf("{\\"elapsed_ms\\":%.6f,\\"checksum\\":\\"%s\\"}\\n", elapsed, format(acc, scientific = FALSE, trim = TRUE)))
`,
  "prime-sieve-200k": `sieve <- rep(TRUE, 200001)
sieve[1] <- FALSE
sieve[2] <- FALSE
start <- proc.time()[["elapsed"]]
for (p in 2:447) {
  if (sieve[p + 1]) {
    multiple <- p * p
    while (multiple <= 200000) {
      sieve[multiple + 1] <- FALSE
      multiple <- multiple + p
    }
  }
}
acc <- sum(which(sieve) - 1)
elapsed <- (proc.time()[["elapsed"]] - start) * 1000.0
cat(sprintf("{\\"elapsed_ms\\":%.6f,\\"checksum\\":\\"%s\\"}\\n", elapsed, format(acc, scientific = FALSE, trim = TRUE)))
`,
  "gcd-batch": `gcd_int <- function(a, b) {
  while (b != 0) {
    next_value <- a %% b
    a <- b
    b <- next_value
  }
  a
}

start <- proc.time()[["elapsed"]]
acc <- 0
for (i in 1:200000) {
  acc <- acc + gcd_int(i * 91 + 17, i * 37 + 11)
}
elapsed <- (proc.time()[["elapsed"]] - start) * 1000.0
cat(sprintf("{\\"elapsed_ms\\":%.6f,\\"checksum\\":\\"%s\\"}\\n", elapsed, format(acc, scientific = FALSE, trim = TRUE)))
`,
  "matrix-48": `start <- proc.time()[["elapsed"]]
acc <- 0.0
for (i in 0:47) {
  for (j in 0:47) {
    sum_value <- 0.0
    for (k in 0:47) {
      a <- (((i * 17 + k * 13) %% 29) + 1) / 10.0
      b <- (((k * 11 + j * 7) %% 31) + 1) / 11.0
      sum_value <- sum_value + a * b
    }
    acc <- acc + sum_value * (((i + j) %% 5) + 1)
  }
}
elapsed <- (proc.time()[["elapsed"]] - start) * 1000.0
cat(sprintf("{\\"elapsed_ms\\":%.6f,\\"checksum\\":\\"%s\\"}\\n", elapsed, format(round(acc * 1000.0), scientific = FALSE, trim = TRUE)))
`,
  "dot-product": `start <- proc.time()[["elapsed"]]
acc <- 0.0
for (i in 0:299999) {
  left <- ((i %% 97) + 1) * 0.25
  right <- (((i * 7) %% 89) + 1) * 0.5
  acc <- acc + left * right
}
elapsed <- (proc.time()[["elapsed"]] - start) * 1000.0
cat(sprintf("{\\"elapsed_ms\\":%.6f,\\"checksum\\":\\"%s\\"}\\n", elapsed, format(round(acc * 1000.0), scientific = FALSE, trim = TRUE)))
`,
  "collatz-50k": `collatz_steps <- function(value) {
  steps <- 0
  while (value != 1) {
    value <- if ((value %% 2) == 0) value / 2 else value * 3 + 1
    steps <- steps + 1
  }
  steps
}

start <- proc.time()[["elapsed"]]
acc <- 0
for (i in 1:50000) {
  acc <- acc + collatz_steps(i * 19 + 27)
}
elapsed <- (proc.time()[["elapsed"]] - start) * 1000.0
cat(sprintf("{\\"elapsed_ms\\":%.6f,\\"checksum\\":\\"%s\\"}\\n", elapsed, format(acc, scientific = FALSE, trim = TRUE)))
`,
  "branchy-arithmetic": `start <- proc.time()[["elapsed"]]
acc <- 0
for (raw_i in 0:999999) {
  i <- as.numeric(raw_i)
  branch <- i %% 5
  if (branch == 0) {
    acc <- acc + i %/% 5 + 11
  } else if (branch == 1) {
    acc <- acc + i * 3 + 7
  } else if (branch == 2) {
    acc <- acc + ((i * 17 + 19) %% 1009)
  } else if (branch == 3) {
    acc <- acc + ((i * i) %% 1231)
  } else {
    acc <- acc + ((i %% 97) * 13)
  }
}
elapsed <- (proc.time()[["elapsed"]] - start) * 1000.0
cat(sprintf("{\\"elapsed_ms\\":%.6f,\\"checksum\\":\\"%s\\"}\\n", elapsed, format(acc, scientific = FALSE, trim = TRUE)))
`,
});

Object.assign(benchmarkTemplates.fortran, {
  "array-weighted-sum": `program benchmark
  implicit none
  integer(kind=8) :: i, acc, value
  integer(kind=8) :: start_count, end_count, rate
  real(8) :: elapsed

  acc = 0
  call system_clock(start_count, rate)
  do i = 0_8, 199999_8
    value = mod(i * 73_8 + 19_8, 1009_8)
    acc = acc + value * (mod(i, 17_8) + 1_8)
  end do
  call system_clock(end_count, rate)
  elapsed = dble(end_count - start_count) * 1000.0d0 / dble(rate)
  write(*,'(A,F12.6,A,I0,A)') '{"elapsed_ms":', elapsed, ',"checksum":', acc, '}'
end program benchmark
`,
  "prime-sieve-200k": `program benchmark
  implicit none
  integer :: p, multiple, i
  logical :: sieve(0:200000)
  integer(kind=8) :: acc, start_count, end_count, rate
  real(8) :: elapsed

  sieve = .true.
  sieve(0) = .false.
  sieve(1) = .false.
  acc = 0
  call system_clock(start_count, rate)
  do p = 2, 447
    if (sieve(p)) then
      do multiple = p * p, 200000, p
        sieve(multiple) = .false.
      end do
    end if
  end do
  do i = 2, 200000
    if (sieve(i)) acc = acc + i
  end do
  call system_clock(end_count, rate)
  elapsed = dble(end_count - start_count) * 1000.0d0 / dble(rate)
  write(*,'(A,F12.6,A,I0,A)') '{"elapsed_ms":', elapsed, ',"checksum":', acc, '}'
end program benchmark
`,
  "gcd-batch": `program benchmark
  implicit none
  integer(kind=8) :: i, acc, start_count, end_count, rate
  real(8) :: elapsed

  acc = 0
  call system_clock(start_count, rate)
  do i = 1_8, 200000_8
    acc = acc + gcd64(i * 91_8 + 17_8, i * 37_8 + 11_8)
  end do
  call system_clock(end_count, rate)
  elapsed = dble(end_count - start_count) * 1000.0d0 / dble(rate)
  write(*,'(A,F12.6,A,I0,A)') '{"elapsed_ms":', elapsed, ',"checksum":', acc, '}'

contains
  function gcd64(a, b) result(value)
    integer(kind=8), intent(in) :: a, b
    integer(kind=8) :: value, left, right, next_value
    left = a
    right = b
    do while (right /= 0_8)
      next_value = mod(left, right)
      left = right
      right = next_value
    end do
    value = left
  end function gcd64
end program benchmark
`,
  "matrix-48": `program benchmark
  implicit none
  integer :: i, j, k
  integer(kind=8) :: start_count, end_count, rate, checksum
  real(8) :: elapsed, acc, sum_value, a, b

  acc = 0.0d0
  call system_clock(start_count, rate)
  do i = 0, 47
    do j = 0, 47
      sum_value = 0.0d0
      do k = 0, 47
        a = dble(mod(i * 17 + k * 13, 29) + 1) / 10.0d0
        b = dble(mod(k * 11 + j * 7, 31) + 1) / 11.0d0
        sum_value = sum_value + a * b
      end do
      acc = acc + sum_value * dble(mod(i + j, 5) + 1)
    end do
  end do
  call system_clock(end_count, rate)
  elapsed = dble(end_count - start_count) * 1000.0d0 / dble(rate)
  checksum = nint(acc * 1000.0d0, kind=8)
  write(*,'(A,F12.6,A,I0,A)') '{"elapsed_ms":', elapsed, ',"checksum":', checksum, '}'
end program benchmark
`,
  "dot-product": `program benchmark
  implicit none
  integer :: i
  integer(kind=8) :: start_count, end_count, rate, checksum
  real(8) :: elapsed, acc, left, right

  acc = 0.0d0
  call system_clock(start_count, rate)
  do i = 0, 299999
    left = dble(mod(i, 97) + 1) * 0.25d0
    right = dble(mod(i * 7, 89) + 1) * 0.5d0
    acc = acc + left * right
  end do
  call system_clock(end_count, rate)
  elapsed = dble(end_count - start_count) * 1000.0d0 / dble(rate)
  checksum = nint(acc * 1000.0d0, kind=8)
  write(*,'(A,F12.6,A,I0,A)') '{"elapsed_ms":', elapsed, ',"checksum":', checksum, '}'
end program benchmark
`,
  "collatz-50k": `program benchmark
  implicit none
  integer(kind=8) :: i, acc, start_count, end_count, rate
  real(8) :: elapsed

  acc = 0
  call system_clock(start_count, rate)
  do i = 1_8, 50000_8
    acc = acc + collatz_steps(i * 19_8 + 27_8)
  end do
  call system_clock(end_count, rate)
  elapsed = dble(end_count - start_count) * 1000.0d0 / dble(rate)
  write(*,'(A,F12.6,A,I0,A)') '{"elapsed_ms":', elapsed, ',"checksum":', acc, '}'

contains
  function collatz_steps(value) result(steps)
    integer(kind=8), intent(in) :: value
    integer(kind=8) :: steps, current
    current = value
    steps = 0
    do while (current /= 1_8)
      if (mod(current, 2_8) == 0_8) then
        current = current / 2_8
      else
        current = current * 3_8 + 1_8
      end if
      steps = steps + 1_8
    end do
  end function collatz_steps
end program benchmark
`,
  "branchy-arithmetic": `program benchmark
  implicit none
  integer(kind=8) :: i, acc, start_count, end_count, rate
  real(8) :: elapsed

  acc = 0
  call system_clock(start_count, rate)
  do i = 0_8, 999999_8
    select case (mod(i, 5_8))
      case (0_8)
        acc = acc + i / 5_8 + 11_8
      case (1_8)
        acc = acc + i * 3_8 + 7_8
      case (2_8)
        acc = acc + mod(i * 17_8 + 19_8, 1009_8)
      case (3_8)
        acc = acc + mod(i * i, 1231_8)
      case default
        acc = acc + mod(i, 97_8) * 13_8
    end select
  end do
  call system_clock(end_count, rate)
  elapsed = dble(end_count - start_count) * 1000.0d0 / dble(rate)
  write(*,'(A,F12.6,A,I0,A)') '{"elapsed_ms":', elapsed, ',"checksum":', acc, '}'
end program benchmark
`,
});

Object.assign(benchmarkTemplates.scala, {
  "array-weighted-sum": `object BenchmarkTask {
  def main(args: Array[String]): Unit = {
    var acc = 0L
    val start = System.nanoTime()
    var i = 0L
    while (i < 200000L) {
      val value = (i * 73L + 19L) % 1009L
      acc += value * ((i % 17L) + 1L)
      i += 1
    }
    val elapsed = (System.nanoTime() - start) / 1000000.0
    println(java.lang.String.format(java.util.Locale.US, "{\\"elapsed_ms\\":%.6f,\\"checksum\\":%d}", Double.box(elapsed), Long.box(acc)))
  }
}
`,
  "prime-sieve-200k": `object BenchmarkTask {
  def main(args: Array[String]): Unit = {
    val sieve = Array.fill(200001)(true)
    sieve(0) = false
    sieve(1) = false
    val start = System.nanoTime()
    var p = 2
    while (p * p <= 200000) {
      if (sieve(p)) {
        var multiple = p * p
        while (multiple <= 200000) {
          sieve(multiple) = false
          multiple += p
        }
      }
      p += 1
    }
    var acc = 0L
    var i = 2
    while (i <= 200000) {
      if (sieve(i)) acc += i
      i += 1
    }
    val elapsed = (System.nanoTime() - start) / 1000000.0
    println(java.lang.String.format(java.util.Locale.US, "{\\"elapsed_ms\\":%.6f,\\"checksum\\":%d}", Double.box(elapsed), Long.box(acc)))
  }
}
`,
  "gcd-batch": `object BenchmarkTask {
  def gcd(a: Long, b: Long): Long = {
    var left = a
    var right = b
    while (right != 0L) {
      val next = left % right
      left = right
      right = next
    }
    left
  }

  def main(args: Array[String]): Unit = {
    var acc = 0L
    val start = System.nanoTime()
    var i = 1L
    while (i <= 200000L) {
      acc += gcd(i * 91L + 17L, i * 37L + 11L)
      i += 1
    }
    val elapsed = (System.nanoTime() - start) / 1000000.0
    println(java.lang.String.format(java.util.Locale.US, "{\\"elapsed_ms\\":%.6f,\\"checksum\\":%d}", Double.box(elapsed), Long.box(acc)))
  }
}
`,
  "matrix-48": `object BenchmarkTask {
  def main(args: Array[String]): Unit = {
    var acc = 0.0
    val start = System.nanoTime()
    var i = 0
    while (i < 48) {
      var j = 0
      while (j < 48) {
        var sum = 0.0
        var k = 0
        while (k < 48) {
          val a = (((i * 17 + k * 13) % 29) + 1) / 10.0
          val b = (((k * 11 + j * 7) % 31) + 1) / 11.0
          sum += a * b
          k += 1
        }
        acc += sum * (((i + j) % 5) + 1)
        j += 1
      }
      i += 1
    }
    val elapsed = (System.nanoTime() - start) / 1000000.0
    println(java.lang.String.format(java.util.Locale.US, "{\\"elapsed_ms\\":%.6f,\\"checksum\\":%d}", Double.box(elapsed), Long.box(math.round(acc * 1000.0))))
  }
}
`,
  "dot-product": `object BenchmarkTask {
  def main(args: Array[String]): Unit = {
    var acc = 0.0
    val start = System.nanoTime()
    var i = 0
    while (i < 300000) {
      val left = ((i % 97) + 1) * 0.25
      val right = (((i * 7) % 89) + 1) * 0.5
      acc += left * right
      i += 1
    }
    val elapsed = (System.nanoTime() - start) / 1000000.0
    println(java.lang.String.format(java.util.Locale.US, "{\\"elapsed_ms\\":%.6f,\\"checksum\\":%d}", Double.box(elapsed), Long.box(math.round(acc * 1000.0))))
  }
}
`,
  "collatz-50k": `object BenchmarkTask {
  def collatzSteps(value: Long): Long = {
    var current = value
    var steps = 0L
    while (current != 1L) {
      current = if (current % 2L == 0L) current / 2L else current * 3L + 1L
      steps += 1L
    }
    steps
  }

  def main(args: Array[String]): Unit = {
    var acc = 0L
    val start = System.nanoTime()
    var i = 1L
    while (i <= 50000L) {
      acc += collatzSteps(i * 19L + 27L)
      i += 1L
    }
    val elapsed = (System.nanoTime() - start) / 1000000.0
    println(java.lang.String.format(java.util.Locale.US, "{\\"elapsed_ms\\":%.6f,\\"checksum\\":%d}", Double.box(elapsed), Long.box(acc)))
  }
}
`,
  "branchy-arithmetic": `object BenchmarkTask {
  def main(args: Array[String]): Unit = {
    var acc = 0L
    val start = System.nanoTime()
    var i = 0L
    while (i < 1000000L) {
      (i % 5L).toInt match {
        case 0 => acc += i / 5L + 11L
        case 1 => acc += i * 3L + 7L
        case 2 => acc += (i * 17L + 19L) % 1009L
        case 3 => acc += (i * i) % 1231L
        case _ => acc += (i % 97L) * 13L
      }
      i += 1L
    }
    val elapsed = (System.nanoTime() - start) / 1000000.0
    println(java.lang.String.format(java.util.Locale.US, "{\\"elapsed_ms\\":%.6f,\\"checksum\\":%d}", Double.box(elapsed), Long.box(acc)))
  }
}
`,
});

Object.assign(benchmarkTemplates.zig, {
  "array-weighted-sum": `const std = @import("std");
const c = @cImport({
    @cInclude("time.h");
});

pub fn main() !void {
    var acc: u64 = 0;
    var start: c.timespec = undefined;
    var end: c.timespec = undefined;
    _ = c.clock_gettime(c.CLOCK_MONOTONIC, &start);
    var i: u64 = 0;
    while (i < 200_000) : (i += 1) {
        const value = (i * 73 + 19) % 1009;
        acc += value * ((i % 17) + 1);
    }
    _ = c.clock_gettime(c.CLOCK_MONOTONIC, &end);
    const elapsed_ms = (@as(f64, @floatFromInt(end.tv_sec - start.tv_sec)) * 1000.0) +
        (@as(f64, @floatFromInt(end.tv_nsec - start.tv_nsec)) / 1_000_000.0);
    std.debug.print("{{\\"elapsed_ms\\":{d:.6},\\"checksum\\":{d}}}\\n", .{ elapsed_ms, acc });
}
`,
  "prime-sieve-200k": `const std = @import("std");
const c = @cImport({
    @cInclude("time.h");
});

pub fn main() !void {
    var sieve = [_]bool{true} ** 200001;
    sieve[0] = false;
    sieve[1] = false;
    var acc: u64 = 0;
    var start: c.timespec = undefined;
    var end: c.timespec = undefined;
    _ = c.clock_gettime(c.CLOCK_MONOTONIC, &start);
    var p: usize = 2;
    while (p * p <= 200000) : (p += 1) {
        if (sieve[p]) {
            var multiple = p * p;
            while (multiple <= 200000) : (multiple += p) {
                sieve[multiple] = false;
            }
        }
    }
    var i: usize = 2;
    while (i <= 200000) : (i += 1) {
        if (sieve[i]) acc += i;
    }
    _ = c.clock_gettime(c.CLOCK_MONOTONIC, &end);
    const elapsed_ms = (@as(f64, @floatFromInt(end.tv_sec - start.tv_sec)) * 1000.0) +
        (@as(f64, @floatFromInt(end.tv_nsec - start.tv_nsec)) / 1_000_000.0);
    std.debug.print("{{\\"elapsed_ms\\":{d:.6},\\"checksum\\":{d}}}\\n", .{ elapsed_ms, acc });
}
`,
  "gcd-batch": `const std = @import("std");
const c = @cImport({
    @cInclude("time.h");
});

fn gcd(a: u64, b: u64) u64 {
    var left = a;
    var right = b;
    while (right != 0) {
        const next = left % right;
        left = right;
        right = next;
    }
    return left;
}

pub fn main() !void {
    var acc: u64 = 0;
    var start: c.timespec = undefined;
    var end: c.timespec = undefined;
    _ = c.clock_gettime(c.CLOCK_MONOTONIC, &start);
    var i: u64 = 1;
    while (i <= 200_000) : (i += 1) {
        acc += gcd(i * 91 + 17, i * 37 + 11);
    }
    _ = c.clock_gettime(c.CLOCK_MONOTONIC, &end);
    const elapsed_ms = (@as(f64, @floatFromInt(end.tv_sec - start.tv_sec)) * 1000.0) +
        (@as(f64, @floatFromInt(end.tv_nsec - start.tv_nsec)) / 1_000_000.0);
    std.debug.print("{{\\"elapsed_ms\\":{d:.6},\\"checksum\\":{d}}}\\n", .{ elapsed_ms, acc });
}
`,
  "matrix-48": `const std = @import("std");
const c = @cImport({
    @cInclude("time.h");
});

pub fn main() !void {
    var acc: f64 = 0.0;
    var start: c.timespec = undefined;
    var end: c.timespec = undefined;
    _ = c.clock_gettime(c.CLOCK_MONOTONIC, &start);
    var i: i32 = 0;
    while (i < 48) : (i += 1) {
        var j: i32 = 0;
        while (j < 48) : (j += 1) {
            var sum: f64 = 0.0;
            var k: i32 = 0;
            while (k < 48) : (k += 1) {
                const a = @as(f64, @floatFromInt(@mod(i * 17 + k * 13, 29) + 1)) / 10.0;
                const b = @as(f64, @floatFromInt(@mod(k * 11 + j * 7, 31) + 1)) / 11.0;
                sum += a * b;
            }
            acc += sum * @as(f64, @floatFromInt(@mod(i + j, 5) + 1));
        }
    }
    _ = c.clock_gettime(c.CLOCK_MONOTONIC, &end);
    const elapsed_ms = (@as(f64, @floatFromInt(end.tv_sec - start.tv_sec)) * 1000.0) +
        (@as(f64, @floatFromInt(end.tv_nsec - start.tv_nsec)) / 1_000_000.0);
    std.debug.print("{{\\"elapsed_ms\\":{d:.6},\\"checksum\\":{d}}}\\n", .{ elapsed_ms, @as(i64, @intFromFloat(@round(acc * 1000.0))) });
}
`,
  "dot-product": `const std = @import("std");
const c = @cImport({
    @cInclude("time.h");
});

pub fn main() !void {
    var acc: f64 = 0.0;
    var start: c.timespec = undefined;
    var end: c.timespec = undefined;
    _ = c.clock_gettime(c.CLOCK_MONOTONIC, &start);
    var i: i32 = 0;
    while (i < 300_000) : (i += 1) {
        const left = @as(f64, @floatFromInt(@mod(i, 97) + 1)) * 0.25;
        const right = @as(f64, @floatFromInt(@mod(i * 7, 89) + 1)) * 0.5;
        acc += left * right;
    }
    _ = c.clock_gettime(c.CLOCK_MONOTONIC, &end);
    const elapsed_ms = (@as(f64, @floatFromInt(end.tv_sec - start.tv_sec)) * 1000.0) +
        (@as(f64, @floatFromInt(end.tv_nsec - start.tv_nsec)) / 1_000_000.0);
    std.debug.print("{{\\"elapsed_ms\\":{d:.6},\\"checksum\\":{d}}}\\n", .{ elapsed_ms, @as(i64, @intFromFloat(@round(acc * 1000.0))) });
}
`,
  "collatz-50k": `const std = @import("std");
const c = @cImport({
    @cInclude("time.h");
});

fn collatzSteps(value: u64) u64 {
    var current = value;
    var steps: u64 = 0;
    while (current != 1) {
        current = if (current % 2 == 0) current / 2 else current * 3 + 1;
        steps += 1;
    }
    return steps;
}

pub fn main() !void {
    var acc: u64 = 0;
    var start: c.timespec = undefined;
    var end: c.timespec = undefined;
    _ = c.clock_gettime(c.CLOCK_MONOTONIC, &start);
    var i: u64 = 1;
    while (i <= 50_000) : (i += 1) {
        acc += collatzSteps(i * 19 + 27);
    }
    _ = c.clock_gettime(c.CLOCK_MONOTONIC, &end);
    const elapsed_ms = (@as(f64, @floatFromInt(end.tv_sec - start.tv_sec)) * 1000.0) +
        (@as(f64, @floatFromInt(end.tv_nsec - start.tv_nsec)) / 1_000_000.0);
    std.debug.print("{{\\"elapsed_ms\\":{d:.6},\\"checksum\\":{d}}}\\n", .{ elapsed_ms, acc });
}
`,
  "branchy-arithmetic": `const std = @import("std");
const c = @cImport({
    @cInclude("time.h");
});

pub fn main() !void {
    var acc: u64 = 0;
    var start: c.timespec = undefined;
    var end: c.timespec = undefined;
    _ = c.clock_gettime(c.CLOCK_MONOTONIC, &start);
    var i: u64 = 0;
    while (i < 1_000_000) : (i += 1) {
        switch (i % 5) {
            0 => acc += i / 5 + 11,
            1 => acc += i * 3 + 7,
            2 => acc += (i * 17 + 19) % 1009,
            3 => acc += (i * i) % 1231,
            else => acc += (i % 97) * 13,
        }
    }
    _ = c.clock_gettime(c.CLOCK_MONOTONIC, &end);
    const elapsed_ms = (@as(f64, @floatFromInt(end.tv_sec - start.tv_sec)) * 1000.0) +
        (@as(f64, @floatFromInt(end.tv_nsec - start.tv_nsec)) / 1_000_000.0);
    std.debug.print("{{\\"elapsed_ms\\":{d:.6},\\"checksum\\":{d}}}\\n", .{ elapsed_ms, acc });
}
`,
});

function getSource(languageId, benchmarkId) {
  return benchmarkTemplates[languageId]?.[benchmarkId] ?? null;
}

function getCSharpProjectFile() {
  return `<Project Sdk="Microsoft.NET.Sdk">
  <PropertyGroup>
    <OutputType>Exe</OutputType>
    <TargetFramework>net10.0</TargetFramework>
    <ImplicitUsings>enable</ImplicitUsings>
    <Nullable>disable</Nullable>
    <InvariantGlobalization>true</InvariantGlobalization>
    <AssemblyName>BenchmarkTask</AssemblyName>
  </PropertyGroup>
</Project>
`;
}

export const languageDefinitions = [
  {
    id: "c",
    name: "C",
    kind: "compiled",
    sourceFile: "benchmark.c",
    commandCandidates: { clang: ["clang"] },
    versionCommand: (commands) => [commands.clang, ["--version"]],
    compileCommand: (ctx) => [ctx.commands.clang, ["-O3", ctx.sourcePath, "-lm", "-o", ctx.binaryPath]],
    runCommand: (ctx) => [ctx.binaryPath, []],
  },
  {
    id: "cpp",
    name: "C++",
    kind: "compiled",
    sourceFile: "benchmark.cpp",
    commandCandidates: { clangxx: ["clang++"] },
    versionCommand: (commands) => [commands.clangxx, ["--version"]],
    compileCommand: (ctx) => [ctx.commands.clangxx, ["-O3", ctx.sourcePath, "-std=c++20", "-o", ctx.binaryPath]],
    runCommand: (ctx) => [ctx.binaryPath, []],
  },
  {
    id: "objc",
    name: "Objective-C",
    kind: "compiled",
    sourceFile: "benchmark.m",
    commandCandidates: { clang: ["clang"] },
    versionCommand: (commands) => [commands.clang, ["--version"]],
    compileCommand: (ctx) => [
      ctx.commands.clang,
      ["-O3", ctx.sourcePath, "-framework", "Foundation", "-o", ctx.binaryPath],
    ],
    runCommand: (ctx) => [ctx.binaryPath, []],
  },
  {
    id: "swift",
    name: "Swift",
    kind: "compiled",
    sourceFile: "main.swift",
    commandCandidates: { swiftc: ["swiftc"], swift: ["swift"] },
    versionCommand: (commands) => [commands.swift, ["--version"]],
    compileCommand: (ctx) => [ctx.commands.swiftc, ["-O", ctx.sourcePath, "-o", ctx.binaryPath]],
    runCommand: (ctx) => [ctx.binaryPath, []],
  },
  {
    id: "go",
    name: "Go",
    kind: "compiled",
    sourceFile: "main.go",
    commandCandidates: { go: ["go"] },
    versionCommand: (commands) => [commands.go, ["version"]],
    compileCommand: (ctx) => [ctx.commands.go, ["build", "-o", ctx.binaryPath, ctx.sourcePath]],
    runCommand: (ctx) => [ctx.binaryPath, []],
  },
  {
    id: "java",
    name: "Java",
    kind: "compiled",
    sourceFile: "BenchmarkTask.java",
    commandCandidates: { javac: ["javac"], java: ["java"] },
    versionCommand: (commands) => [commands.javac, ["-version"]],
    compileCommand: (ctx) => [ctx.commands.javac, [ctx.sourcePath]],
    runCommand: (ctx) => [ctx.commands.java, ["-cp", ctx.tempDir, "BenchmarkTask"]],
  },
  {
    id: "kotlin",
    name: "Kotlin",
    kind: "compiled",
    sourceFile: "BenchmarkTask.kt",
    commandCandidates: { kotlinc: ["kotlinc"], java: ["java"] },
    versionCommand: (commands) => [commands.kotlinc, ["-version"]],
    compileCommand: (ctx) => [
      ctx.commands.kotlinc,
      [ctx.sourcePath, "-include-runtime", "-d", ctx.jarPath],
    ],
    runCommand: (ctx) => [ctx.commands.java, ["-jar", ctx.jarPath]],
  },
  {
    id: "node",
    name: "JavaScript",
    kind: "interpreted",
    sourceFile: "benchmark.js",
    commandCandidates: { node: ["node"] },
    versionCommand: (commands) => [commands.node, ["--version"]],
    compileCommand: null,
    runCommand: (ctx) => [ctx.commands.node, [ctx.sourcePath]],
  },
  {
    id: "python",
    name: "Python",
    kind: "interpreted",
    sourceFile: "benchmark.py",
    commandCandidates: { python3: ["python3"] },
    versionCommand: (commands) => [commands.python3, ["--version"]],
    compileCommand: null,
    runCommand: (ctx) => [ctx.commands.python3, [ctx.sourcePath]],
  },
  {
    id: "ruby",
    name: "Ruby",
    kind: "interpreted",
    sourceFile: "benchmark.rb",
    commandCandidates: { ruby: ["ruby"] },
    versionCommand: (commands) => [commands.ruby, ["--version"]],
    compileCommand: null,
    runCommand: (ctx) => [ctx.commands.ruby, [ctx.sourcePath]],
  },
  {
    id: "perl",
    name: "Perl",
    kind: "interpreted",
    sourceFile: "benchmark.pl",
    commandCandidates: { perl: ["perl"] },
    versionCommand: (commands) => [commands.perl, ["-e", "print $^V"]],
    compileCommand: null,
    runCommand: (ctx) => [ctx.commands.perl, [ctx.sourcePath]],
  },
  {
    id: "php",
    name: "PHP",
    kind: "interpreted",
    sourceFile: "benchmark.php",
    commandCandidates: { php: ["php"] },
    versionCommand: (commands) => [commands.php, ["-v"]],
    compileCommand: null,
    runCommand: (ctx) => [ctx.commands.php, [ctx.sourcePath]],
  },
  {
    id: "lua",
    name: "Lua",
    kind: "interpreted",
    sourceFile: "benchmark.lua",
    commandCandidates: { lua: ["lua"] },
    versionCommand: (commands) => [commands.lua, ["-v"]],
    compileCommand: null,
    runCommand: (ctx) => [ctx.commands.lua, [ctx.sourcePath]],
  },
  {
    id: "rust",
    name: "Rust",
    kind: "compiled",
    sourceFile: "main.rs",
    commandCandidates: { rustc: ["rustc"] },
    versionCommand: (commands) => [commands.rustc, ["--version"]],
    compileCommand: (ctx) => [ctx.commands.rustc, ["-O", ctx.sourcePath, "-o", ctx.binaryPath]],
    runCommand: (ctx) => [ctx.binaryPath, []],
  },
  {
    id: "csharp",
    name: "C#",
    kind: "compiled",
    sourceFile: "Program.cs",
    commandCandidates: { dotnet: ["dotnet"] },
    versionCommand: (commands) => [commands.dotnet, ["--version"]],
    renderFiles: (benchmark) => ({
      "Program.cs": getSource("csharp", benchmark.id),
      "BenchmarkTask.csproj": getCSharpProjectFile(),
    }),
    compileCommand: (ctx) => [
      ctx.commands.dotnet,
      [
        "build",
        ctx.projectFilePath,
        "-c",
        "Release",
        "-nologo",
        "--verbosity",
        "quiet",
        "-o",
        ctx.outputDir,
      ],
    ],
    runCommand: (ctx) => [ctx.commands.dotnet, [path.join(ctx.outputDir, "BenchmarkTask.dll")]],
  },
  {
    id: "julia",
    name: "Julia",
    kind: "interpreted",
    sourceFile: "benchmark.jl",
    commandCandidates: { julia: ["julia"] },
    versionCommand: (commands) => [commands.julia, ["--version"]],
    compileCommand: null,
    runCommand: (ctx) => [ctx.commands.julia, [ctx.sourcePath]],
  },
  {
    id: "r",
    name: "R",
    kind: "interpreted",
    sourceFile: "benchmark.R",
    commandCandidates: { rscript: ["Rscript"] },
    versionCommand: (commands) => [commands.rscript, ["--version"]],
    compileCommand: null,
    runCommand: (ctx) => [ctx.commands.rscript, [ctx.sourcePath]],
  },
  {
    id: "fortran",
    name: "Fortran",
    kind: "compiled",
    sourceFile: "benchmark.f90",
    commandCandidates: {
      gfortran: ["gfortran", "gfortran-15", "gfortran-14", "gfortran-13"],
    },
    versionCommand: (commands) => [commands.gfortran, ["--version"]],
    compileCommand: (ctx) => [ctx.commands.gfortran, ["-O3", ctx.sourcePath, "-o", ctx.binaryPath]],
    runCommand: (ctx) => [ctx.binaryPath, []],
  },
  {
    id: "scala",
    name: "Scala",
    kind: "compiled",
    sourceFile: "BenchmarkTask.scala",
    commandCandidates: { scala: ["scala"] },
    versionCommand: (commands) => [commands.scala, ["version"]],
    compileCommand: (ctx) => [ctx.commands.scala, ["compile", "--server=false", ctx.sourcePath]],
    runCommand: (ctx) => [ctx.commands.scala, ["run", "--server=false", ctx.sourcePath]],
  },
  {
    id: "zig",
    name: "Zig",
    kind: "compiled",
    sourceFile: "main.zig",
    commandCandidates: { zig: ["zig"] },
    versionCommand: (commands) => [commands.zig, ["version"]],
    compileCommand: (ctx) => [
      ctx.commands.zig,
      ["build-exe", ctx.sourcePath, "-O", "ReleaseFast", "-lc", `-femit-bin=${ctx.binaryPath}`],
    ],
    runCommand: (ctx) => [ctx.binaryPath, []],
  },
];

async function resolveLanguageToolchain(definition) {
  const commands = {};

  for (const [alias, candidates] of Object.entries(definition.commandCandidates)) {
    const resolved = await resolveCommand(candidates);
    if (!resolved) {
      return null;
    }
    commands[alias] = resolved;
  }

  return commands;
}

async function prepareLanguageFiles(definition, benchmark, tempDir) {
  const files =
    definition.renderFiles?.(benchmark) ?? {
      [definition.sourceFile]: getSource(definition.id, benchmark.id),
    };

  for (const [relativePath, source] of Object.entries(files)) {
    if (!source) {
      throw new Error(`No source template for ${definition.id} / ${benchmark.id}`);
    }

    const absolutePath = path.join(tempDir, relativePath);
    await fs.mkdir(path.dirname(absolutePath), { recursive: true });
    await fs.writeFile(absolutePath, source);
  }
}

async function benchmarkLanguage(definition, commands, benchmark, tempRoot) {
  const version = await getVersionString(definition, commands);
  const tempDir = await fs.mkdtemp(path.join(tempRoot, `${definition.id}-${benchmark.id}-`));
  await prepareLanguageFiles(definition, benchmark, tempDir);

  const ctx = {
    benchmark,
    tempDir,
    commands,
    sourcePath: path.join(tempDir, definition.sourceFile),
    binaryPath: path.join(tempDir, "program"),
    jarPath: path.join(tempDir, "program.jar"),
    outputDir: path.join(tempDir, "out"),
    projectFilePath: path.join(tempDir, "BenchmarkTask.csproj"),
  };

  let compileMs = null;
  let compileCommandString = "";

  if (definition.compileCommand) {
    const [command, args] = definition.compileCommand(ctx);
    compileCommandString = [command, ...args].join(" ");
    compileMs = await measureCompile(command, args, tempDir);
  }

  const [runCommandName, runArgs] = definition.runCommand(ctx);
  const runCommandString = [runCommandName, ...runArgs].join(" ");

  await runMeasuredProgram(runCommandName, runArgs, tempDir);

  const measuredRuns = [];
  const checksums = [];
  for (let runIndex = 0; runIndex < 4; runIndex += 1) {
    const result = await runMeasuredProgram(runCommandName, runArgs, tempDir);
    measuredRuns.push(result.elapsed_ms);
    checksums.push(String(result.checksum));
  }

  const checksum = checksums[0];
  if (checksums.some((value) => value !== checksum)) {
    throw new Error(
      `Checksum mismatch for ${definition.name} / ${benchmark.label}: ${checksums.join(", ")}`,
    );
  }

  return {
    benchmarkId: benchmark.id,
    benchmarkLabel: benchmark.label,
    benchmarkDescription: benchmark.description,
    languageId: definition.id,
    languageName: definition.name,
    kind: definition.kind,
    version,
    compileMs,
    compileCommand: compileCommandString || "(interpreted)",
    runCommand: runCommandString,
    runsMs: measuredRuns.map(round),
    meanMs: round(mean(measuredRuns)),
    minMs: round(Math.min(...measuredRuns)),
    maxMs: round(Math.max(...measuredRuns)),
    stddevMs: round(stddev(measuredRuns)),
    checksum,
  };
}

export async function getToolchainStatuses() {
  return Promise.all(
    languageDefinitions.map(async (definition) => {
      const commands = await resolveLanguageToolchain(definition);
      const installed = Boolean(commands);
      let version = null;

      if (commands) {
        try {
          version = await getVersionString(definition, commands);
        } catch {
          version = "(installed, version unavailable)";
        }
      }

      return {
        id: definition.id,
        name: definition.name,
        kind: definition.kind,
        installed,
        version,
        commands: commands ?? null,
      };
    }),
  );
}

export async function runBenchmarks(options = {}) {
  const onProgress = options.onProgress ?? (() => {});
  const concurrency = options.concurrency ?? getDefaultConcurrency();
  const requestedLanguageIds = options.languageIds ?? parseCsvEnv("BENCHMARK_LANGUAGES");
  const requestedBenchmarkIds = options.benchmarkIds ?? parseCsvEnv("BENCHMARK_IDS");
  const selectedDefinitions = requestedLanguageIds
    ? languageDefinitions.filter((definition) => requestedLanguageIds.includes(definition.id))
    : languageDefinitions;
  const selectedBenchmarks = requestedBenchmarkIds
    ? benchmarkDefinitions.filter((benchmark) => requestedBenchmarkIds.includes(benchmark.id))
    : benchmarkDefinitions;
  const dataDir = path.resolve("data");
  const tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), "language-benchmarks-"));
  await fs.mkdir(dataDir, { recursive: true });

  try {
    const resolvedToolchains = await Promise.all(
      selectedDefinitions.map(async (definition) => ({
        definition,
        commands: await resolveLanguageToolchain(definition),
      })),
    );

    const availableLanguages = resolvedToolchains.filter((item) => item.commands);
    const missingLanguages = resolvedToolchains
      .filter((item) => !item.commands)
      .map((item) => item.definition.name);

    if (availableLanguages.length === 0) {
      throw new Error("No supported language toolchains are available on this machine.");
    }

    const results = [];
    onProgress({
      type: "suite-start",
      installedLanguageCount: availableLanguages.length,
      targetLanguageCount: targetLanguageIds.length,
      totalBenchmarkCount: selectedBenchmarks.length,
      concurrency,
    });

    for (const benchmark of selectedBenchmarks) {
      console.log(`\nBenchmark: ${benchmark.label}`);
      const runnableLanguages = availableLanguages.filter(({ definition }) =>
        Boolean(getSource(definition.id, benchmark.id)),
      );

      if (runnableLanguages.length === 0) {
        console.warn(`Skipping ${benchmark.label}: no language templates are available yet.`);
        onProgress({
          type: "benchmark-skipped",
          benchmarkId: benchmark.id,
          benchmarkLabel: benchmark.label,
          reason: "no-templates",
        });
        continue;
      }

      onProgress({
        type: "benchmark-start",
        benchmarkId: benchmark.id,
        benchmarkLabel: benchmark.label,
        concurrency,
        runnableLanguageCount: runnableLanguages.length,
      });

      const benchmarkResults = await mapWithConcurrency(
        runnableLanguages,
        concurrency,
        async ({ definition, commands }) => {
          console.log(`  Running ${definition.name}...`);
          onProgress({
            type: "language-start",
            benchmarkId: benchmark.id,
            benchmarkLabel: benchmark.label,
            languageId: definition.id,
            languageName: definition.name,
          });

          try {
            const result = await benchmarkLanguage(definition, commands, benchmark, tempRoot);
            console.log(
              `    mean ${result.meanMs} ms, stddev ${result.stddevMs} ms, checksum ${result.checksum}`,
            );
            onProgress({
              type: "language-complete",
              benchmarkId: benchmark.id,
              benchmarkLabel: benchmark.label,
              languageId: definition.id,
              languageName: definition.name,
              meanMs: result.meanMs,
            });
            return result;
          } catch (error) {
            onProgress({
              type: "language-error",
              benchmarkId: benchmark.id,
              benchmarkLabel: benchmark.label,
              languageId: definition.id,
              languageName: definition.name,
              error: error instanceof Error ? error.message : String(error),
            });
            throw error;
          }
        },
      );

      results.push(...benchmarkResults);
      onProgress({
        type: "benchmark-complete",
        benchmarkId: benchmark.id,
        benchmarkLabel: benchmark.label,
      });
    }

    const dataset = {
      generatedAt: new Date().toISOString(),
      environment: {
        hostname: os.hostname(),
        platform: os.platform(),
        arch: os.arch(),
        release: os.release(),
        cpus: os.cpus()[0]?.model ?? "Unknown CPU",
        availableLanguageIds: availableLanguages.map((item) => item.definition.id),
        availableLanguages: availableLanguages.map((item) => item.definition.name),
        missingLanguages,
      },
      runner: {
        targetLanguageIds,
        targetLanguageCount: targetLanguageIds.length,
        concurrency,
        executionMode: "parallel-language-jobs",
      },
      benchmarks: benchmarkDefinitions,
      results,
    };

    const csvHeader = [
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

    const csvRows = results.map((result) =>
      toCsvRow([
        result.benchmarkId,
        result.benchmarkLabel,
        result.languageId,
        result.languageName,
        result.kind,
        result.version,
        result.compileMs ?? "",
        result.meanMs,
        result.minMs,
        result.maxMs,
        result.stddevMs,
        result.checksum,
        ...result.runsMs,
        result.compileCommand,
        result.runCommand,
      ]),
    );

    await fs.writeFile(
      path.join(dataDir, "benchmark-results.json"),
      `${JSON.stringify(dataset, null, 2)}\n`,
    );
    await fs.writeFile(
      path.join(dataDir, "benchmark-results.js"),
      `window.__BENCHMARK_DATA__ = ${JSON.stringify(dataset, null, 2)};\n`,
    );
    await fs.writeFile(
      path.join(dataDir, "benchmark-results.csv"),
      `${csvHeader.join(",")}\n${csvRows.join("\n")}\n`,
    );

    console.log(`\nWrote ${path.join(dataDir, "benchmark-results.json")}`);
    console.log(`Wrote ${path.join(dataDir, "benchmark-results.js")}`);
    console.log(`Wrote ${path.join(dataDir, "benchmark-results.csv")}`);
    return dataset;
  } finally {
    await fs.rm(tempRoot, { recursive: true, force: true });
  }
}

const invokedPath = process.argv[1] ? path.resolve(process.argv[1]) : null;
const modulePath = fileURLToPath(import.meta.url);

if (invokedPath === modulePath) {
  runBenchmarks().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}
