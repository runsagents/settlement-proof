# Attribution

`settlement-proof` was implemented clean-room. The table records every direct conceptual or textual influence used in v1.

| Source | URL | Borrowed idea | Transformation | Reuse status | License |
| --- | --- | --- | --- | --- | --- |
| Shakhzod / runsagents, `airlocks` | https://github.com/runsagents/airlocks | Verify an agent's completion claim against system-of-record state; halt and report on mismatch rather than fixing inside verification | Specialized the doctrine for payment outcomes and defined agreement checks across processor, ledger, idempotency, reconciliation, and compensation evidence | Concept extended from the author's own related artifact; implementation and prose written anew | CC0 1.0 Universal |
| HumanLayer, `12-factor-agents` | https://github.com/humanlayer/12-factor-agents | Production-oriented agent reliability through deterministic control flow, structured state, and separation of business state from an LLM's words | Applied high-level concepts to a deterministic, read-only payment evidence packet and fail-closed verdict contract | Concept credit only; no prose, code, images, examples, or other CC BY-SA expression reused | Content: CC BY-SA 4.0; code: Apache-2.0 |
| Creative Commons, CC0 1.0 Universal legalcode | https://creativecommons.org/publicdomain/zero/1.0/legalcode.txt | Full legal text for the project's public-domain dedication | Stored as `LICENSE` without substantive alteration | Verbatim legalcode reuse | CC0 1.0 Universal |

No claim is made that this project or its synthetic fixtures have been tested in a production payment environment.

The investigation replay records decisions from [Qwen3-0.6B](https://huggingface.co/Qwen/Qwen3-0.6B-GGUF) run with [llama.cpp](https://github.com/ggml-org/llama.cpp). The model weights and inference server are separate downloads. See [reproduction details](MODEL.md).
