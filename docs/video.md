# Evaluate a video

Start in the repository root with the environment activated and the dataset in `data/`. Keep a separate manifest of your generator, parameters, seed, prompt, actual input files and any resizing or frame padding. Use one generator and one guide source per comparison.

## Export a request

~~~sh
python -m cwbench export data SP-FB-01 direct work/direct
python -m cwbench export data SP-FB-01 white work/author
python -m cwbench export data SP-FB-01 texture work/agent \
  --guide work/replay/texture.mp4 --template seedance_wan_guided
~~~

A request includes the actual video prompt, opening and clock, plus the selected guide when applicable. Without `--guide`, `white` selects the untextured reference guide and `texture` selects the textured reference guide. Default guided text adds one generic guide-following instruction. Use `--template` to choose an adapter text listed under `prompts` in the task JSON. Template text cannot recreate undisclosed provider settings. The five shortened video requests differ from the full Task reader requests. Never use another setting's opening or a guide's initial frame in place of the opening.

Run your own generator on the request. The export command does not contact a video service. Preserve the actual prompt, input transformations and original output. The score measures only the contracted interval. Regular zero-based 24 and 30 fps video is supported, with 24 fps guides of exactly the requested length. Shifted, short or irregular clips fail validation.

## Prepare a film

Here is a complete example using the included soccer submission. Replace its files and model identifiers for a new run. Record the printed seal independently. Keep the generated key outside the reader's view.

~~~sh
S=data/examples/SP-FB-01
SEAL=$(python -m cwbench prepare data SP-FB-01 white "$S/film.mp4" work/eval \
  --guide "$S/white.mp4" --source "GPT-6.2 Astra" --generator "Seedance 2.5" \
  --prompt "$S/prompt.txt")
printf '%s\n' "$SEAL"
~~~

For the untextured reference guide use `white` and omit both `--source` and `--guide`. For Direct use `direct` and omit the same two flags. Supply the actual guide for agent runs. For comparisons involving a resized reference input, retain its identity under a separate source name. Only the original untextured reference condition receives the benchmark composite. Construction and author reference scores cannot be substituted for film scores.

## Obtain independent readings

Each folder in `work/eval/blind/` is a separate reading. Provide only that folder to a reader, in random order. Use the system and user text from `request.json`, followed by images in the listed order. Return a completed copy of `answer-template.json` to `work/eval/answers/<folder-name>.json`. The scorer checks the sealed inputs and rejects missing responses. Keep the original evidence, response files and key private.

An optional online reader uses Yibu Chat Completions with `gpt-6.2-astra`, low reasoning effort and temperature zero. Set `YIBU_API_KEY` through a local secret manager. Do not commit it. This command sends the blind text and images to the service and incurs charges. There is one request per packet. Inspect the packet count before running.

~~~sh
python -m cwbench judge work/eval "$SEAL"
~~~

Use `--jobs 2` for two independent calls at once. `--only task`, `--only content` and `--only timing` select stages. Guided runs need all three stages before scoring. Direct needs Task alone. Existing answers are skipped. If a previous submission has no answer, review the intent and provider history before any further action. Recover a known result under the same packet name or obtain an independent external reading and document the change. A missing answer cannot be replaced with an uncertainty vote.

## Score and aggregate

~~~sh
python -m cwbench score data work/eval "$SEAL" \
  --quality "$S/quality.json" > work/score.json
python -m cwbench aggregate work/score.json
~~~

Pass a [fresh measurement](quality.md) for a new film or omit `--quality` to leave Q unset. This input must match the film hash, setting, clock and frame rate. Aggregate takes multiple per-film JSON files. It checks for duplicate settings or mixing generator, source or rendering. Match the settings between conditions before comparing.

* **Task.** The reader sees the request, opening frame and 48 evenly spaced, timestamped frames within the requested duration. Keep the guide, program and condition labels hidden. The opening check C01 receives half weight. Omit the billiard relay (`P13/R03`) only at scoring time. P, F and U earn 100, 0 and 50. Bounds replace U with 0 and 100. Coverage uses the resolved share of applicable weight.
* **Content.** Compare the film with the submitted guide over the supplied frame groups. Presence and order must both pass. A contradiction on either fails the segment. Otherwise missing evidence is unresolved. Disagreement among segments leaves the item unresolved. Exclude inapplicable items.
* **Timing.** Locate the same event independently in both streams. Compare only events located in the guide. A difference up to ten ticks of a 120 Hz clock earns full credit. Unknown film timing earns half, and absence, early or late earns zero.
* **Sync.** Among transitions located in both streams, report the percentage within ±1/12 second. The scorer reports the guide and paired counts in `synchronization`. Direct has no paired transitions.
* **Fidelity.** Pool the content and timing counts separately across settings, then average the two percentages. Missing denominators yield no score. Direct has no fidelity measure.
* **Overall.** For untextured reference guides, combine 70% mean Task, 20% pooled fidelity and 10% mean Q. Other tracks retain separate measures.

Scores depend on the exact observations. Replaying archived judgments is deterministic. New readers, service updates, resampling and different frame decoders can change the outcome.

## Paired comparisons

Use a separate directory of JSON files from `score` for Direct and for one rendering of the agent guides. Supply one Direct row per generator and setting, and one guided row per generator, setting and agent. Use consistent generator and agent identifiers across settings. Keep each distinct configuration under its own name. For example, with per-video scores under `work/direct-scores/` and `work/agent-scores/`, compare them as follows.

```sh
python -m cwbench compare data work/direct-scores/*.json work/agent-scores/*.json
python -m cwbench compare data work/direct-scores/*.json work/agent-scores/*.json --all-events
```

The first command reports Task. The second uses the `completion` field for the share of settings where every primary event after the opening passed. An unresolved sequence contributes zero to the pass rate and remains distinguishable from a confirmed failure in its per-video output. This flag requires rows scored with the current CLI. The three included examples have no Direct counterparts.

The command checks that each generator has the same matched settings and, within each setting, the same agents and guide hashes. It rejects duplicate rows and mixed renderings. For a partial comparison, report `settings` alongside `total_settings`. An interval requires at least two scenes. Use `--seed` to specify an alternative bootstrap seed. See [paired comparisons](protocol.md#paired-comparisons) for weighting and intervals.
