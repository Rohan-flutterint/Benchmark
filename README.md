# Language Benchmark Race

This repo now contains a benchmark visualization built with plain:

- `HTML`
- `CSS`
- `JavaScript`
- `Canvas 2D`

It takes inspiration from the lane motion of the reference project, but it is rebuilt here from scratch and does not use Clojure.

## What is real

The web UI is driven by locally generated benchmark data.

The pipeline:

1. Generates benchmark source files for each supported language.
2. Compiles languages that need compilation.
3. Runs each benchmark several times locally.
4. Writes:
   - `data/benchmark-results.json`
   - `data/benchmark-results.csv`
5. Loads the JSON into the browser UI.

So the race view reflects actual measurements from the machine where the runner was executed.

## Benchmarks included

- `1 Million Loops`
- `Recursive Fibonacci (36)`
- `Complex Equations`

## Toolchains currently supported in the runner

- `C`
- `C++`
- `Objective-C`
- `Kotlin`
- `JavaScript`
- `PHP`
- `Lua`
- `Rust`
- `C#`
- `Julia`
- `R`
- `Fortran`
- `Scala`
- `Zig`
- `Go`
- `Java`
- `Swift`
- `Python`
- `Ruby`
- `Perl`

The current target set is `20` local benchmarkable languages. The runner automatically skips languages whose compilers/interpreters are not installed, but this machine is now configured with the full target set.

## Generation mode

Benchmark generation now runs from the browser through the `Generate Data` button.

- The server starts benchmark jobs in the background instead of holding one long request open.
- The runner executes language jobs in parallel to reduce total turnaround time.
- The UI polls progress and reloads the fresh dataset when generation completes.

If you want a more isolated pass for debugging or comparison, you can lower concurrency:

```bash
BENCHMARK_CONCURRENCY=1 npm run benchmark
```

## Open the UI

```bash
npm run serve
```

Then open:

- [http://127.0.0.1:8000/index.html](http://127.0.0.1:8000/index.html)

From there, use the `Generate Data` button in the UI to:

- run the local benchmark suite
- regenerate `JSON`, `JS`, and `CSV`
- refresh the race with the new measurements

## CLI fallback

If you want to regenerate without the UI:

```bash
npm run benchmark
```

Useful debug filters:

```bash
BENCHMARK_LANGUAGES=rust,zig BENCHMARK_IDS=million-loops npm run benchmark
```

## Extend it

To add another language, extend [scripts/benchmark-runner.mjs](/Users/dubeyroh/Library/CloudStorage/OneDrive-TheStarsGroup/Desktop/Benchmark/scripts/benchmark-runner.mjs):

- add a language definition
- add source templates for each benchmark
- make sure the toolchain is installed locally

If you want to expand beyond this set, add another language definition plus source templates for each benchmark in [scripts/benchmark-runner.mjs](/Users/dubeyroh/Library/CloudStorage/OneDrive-TheStarsGroup/Desktop/Benchmark/scripts/benchmark-runner.mjs), then install the matching toolchain locally.
