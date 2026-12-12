# Running the investigation with a model

The [public workspace](https://runsagents.github.io/settlement-proof/) replays the choices recorded in [replay.json](docs/replay.json). Each replay reads the bundled records again and recomputes the finding. Only the local server can run a model. The public site never requests credentials.

## Local inference

The recorded run used [Qwen3-0.6B-Q8_0](https://huggingface.co/Qwen/Qwen3-0.6B-GGUF/tree/23749fefcc72300e3a2ad315e1317431b06b590a) with [llama.cpp](https://github.com/ggml-org/llama.cpp) build 12359 on an Apple silicon Mac. The model file is about 640 MB. The following example uses macOS and an installed `llama-server`.

```sh
modeldir=$(mktemp -d)
model="$modeldir/Qwen3-0.6B-Q8_0.gguf"
curl -fL 'https://huggingface.co/Qwen/Qwen3-0.6B-GGUF/resolve/23749fefcc72300e3a2ad315e1317431b06b590a/Qwen3-0.6B-Q8_0.gguf' -o "$model"
echo "9465e63a22add5354d9bb4b99e90117043c7124007664907259bd16d043bb031  $model" | shasum -a 256 -c - &&
llama-server -m "$model" --host 127.0.0.1 --port 18742 --alias Qwen3-0.6B-Q8_0 -np 1 -c 4096 --reasoning off --offline --no-webui
```

In a second terminal, from the repository root, run the evaluation or start the workspace.

```sh
npm run evaluate -- local
npm start -- local
```

Open [the workspace](http://127.0.0.1:4173) and choose **Run local**. **Replay run** always replays the original recording. Stop a server with Ctrl+C. The model file stays in the temporary directory you created.

To deliberately replace the reference recording, run `npm run evaluate -- local --record`. Review the diff, run `npm test` and update the published results to match. Timings and model decisions can vary.

## Optional OpenAI run

Set `OPENAI_API_KEY` and `OPENAI_MODEL` in the server environment. Use a model that supports [Structured Outputs on the Responses API](https://developers.openai.com/api/docs/guides/structured-outputs/). Keep the key outside the checkout. Each run sends synthetic enquiries and requested records to OpenAI and can incur API charges.

```sh
npm start -- openai
```

Choose **Run OpenAI** for one case, or use `npm run evaluate -- openai` for all eight. A complete evaluation makes 36 model calls. Hosted results stay out of the reference recording. The demo accepts only built-in case IDs. Do not put customer data in this project.

## Reading the comparison

The [tool loop](scripts/investigate.mjs) uses a restricted JSON choice at each step. It passes the question, order reference and collected records. A referenced order requires all four reads before a final proposal. Without an order, only the proposal runs and the verifier requires a reference. The broker supplies the merchant scope. Tools can only read.

The rule baseline loads the same data in a fixed order. The model proposal is scored separately. The combined path checks the records independently and uses the rule result for the reply. The model does not write free-form messages. A changed input in the workspace runs the rules alone.

The [review labels](docs/lib/evaluation.js) are held outside the prompt. The score counts exact matches, false confirmations of a bank credit and unnecessary referrals to operations. Durations use elapsed local processing time with the model server already loaded. The proposal and checked result share one timed run. Playback is slowed for readability. API fees exclude local compute. No customer resolution times were measured.
