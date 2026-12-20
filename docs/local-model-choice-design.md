# Local model choice for the email classifier

Decided 2026-12-18 in a grill session (Stage 4, task 1). We will test two local models, qwen3:4b and qwen3:8b, both from the Qwen3 family, with thinking mode off, on a 6 GB graphics card. Llama models are not tested now; they are added later only if Qwen results look weak.

## Terms

- **Model size (B):** billions of numbers (parameters) inside the model; more usually means smarter but bigger and slower. Avoid: "model power".
- **VRAM:** memory on the graphics card (6 GB here, RTX 4050 Laptop). A model that fits entirely in it runs fast; one that spills into regular RAM runs much slower. Avoid: "GPU RAM".

## Why

Charles wants to understand the tradeoffs of the recommended local models and why we use them, and to decide together before downloading more. Constraints from the PRD and PLAN: runs on his 6 GB GPU, costs $0, and email text never leaves the laptop. Plan task 1 asks to test one 3-4B and one 7-8B model; the exact names were an open item.

## Locked decisions

### Q1. Sizes to test: qwen3:4b and qwen3:8b

| Option | Experience | Correctness | Risk | Cost |
|---|---|---|---|---|
| **A. qwen3:4b and qwen3:8b (chosen)** | good | good | good | mixed |
| B. 4B only | good | mixed | mixed | good |
| C. Also a larger model (for example 14B) | poor | mixed | mixed | poor |

Chosen: A. A 4B model is about 2.5 GB and fits fully in VRAM (already downloaded). An 8B model is about 5 GB and may partly spill onto the slower CPU once an email's working memory is added; measuring that gap is the point. Weakest axis is cost: the 8B run is slower per email and the test takes longer.
Rejected: B leaves the question "does bigger help?" unanswered. C: a 14B model would not fit the GPU and would mostly run on the CPU, too slow to use.

### Q2. Model family: Qwen3 only (Llama later if needed)

| Option | Experience | Correctness | Risk | Cost |
|---|---|---|---|---|
| **A. Qwen3 only (chosen)** | good | mixed | mixed | good |
| B. Qwen3 and Llama (four models) | mixed | good | good | poor |

Chosen: A, by Charles. My final recommendation had changed to B, because Charles asked which family is better and I cannot say that from memory (benchmarks tend to favor Qwen3 slightly at equal size and strict JSON output; Llama has wider community tooling; neither is measured on job emails). Charles chose to save about 7 GB of downloads and test time and revisit Llama only if the Qwen results or JSON reliability look weak. Weakest axis: if Qwen has a blind spot on email wording, we find out only after the first test.
Rejected: B (not now): extra downloads and double test time up front. Llama 3.2 3B and Llama 3.1 8B remain the named fallbacks.

### Q3. Thinking mode: off

| Option | Experience | Correctness | Risk | Cost |
|---|---|---|---|---|
| **A. Off (chosen)** | good | mixed | good | good |
| B. On for every email | poor | good | mixed | poor |
| C. Test both and compare | good | good | good | mixed |

Chosen: A. Classification needs only a short label and a confidence, and the speed budget (2-minute schedule, 15-second fast mode) is tight. Weakest axis: it may be less accurate on ambiguous emails.
Rejected: B is several times slower per email. C doubles the test runs; it stays available as a cheap experiment in task 4 if accuracy is the problem.

## Routine choices

None beyond the three decisions above.

## Verified facts

None established by exploration. Sizes (about 2.5 GB for the 4B, about 5 GB for the 8B) and the benchmark remarks are from memory, not measured here. qwen3:4b was downloaded and listed by `ollama list` (2.5 GB). Measured speed and fit of both models come from the task 1 test.

## Risks

- The 8B model may not fit in 6 GB VRAM and run slowly; this is what the test measures.
- Qwen may handle some email wording poorly; fallback is adding Llama.
- Model recommendations came from memory, not a head-to-head; treat results from the test as the real evidence.

## Deferred

- Llama 3.2 3B and Llama 3.1 8B. Reopen if Qwen accuracy, JSON reliability or speed looks weak in tasks 1 or 4.
- Thinking mode on. Reopen in task 4 if accuracy on ambiguous emails is the problem.

## Open threads

- Q1 discussion: Charles asked about differences between model families rather than sizes. Answered in the thread (training data, JSON reliability, context length, speed per size, license); no winner could be named without measuring.
