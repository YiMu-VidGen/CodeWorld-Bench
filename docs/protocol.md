# CodeWorld-Bench evaluation protocol

[Run the examples](../README.md#quick-start) · [Dataset on Hugging Face](https://huggingface.co/datasets/YiMu-VidGen/CodeWorld-Bench) · [Citation](../CITATION.cff)

A program can execute an action outside the camera view. A generator can also preserve a visible mistake. The benchmark therefore checks execution, projection, task satisfaction and guide fidelity separately.

![The program, the camera view and the final video. Figure 1 uses AI-generated illustrations.](assets/overview.jpg)

*Figure 1 from the technical report. The scenes are AI-generated illustrations.*

## Scores

| Question | Evidence | Score |
| --- | --- | --- |
| Did the action occur? | Replayed transforms, geometry and motion | Execution **W** |
| Could the viewer see it? | The program’s untextured camera view | Projection **P** |
| How does the scene look? | Opening frame and textured render | Mean of three 1–10 ratings, mapped to 0–100 |
| Does the video satisfy the request? | Full rubric, request, opening and 48 evenly spaced, timestamped views | **Task** |
| Does the video follow its guide? | Paired observations and independently located transitions | **Fidelity** |
| How does the video look? | Six measurements within the requested duration | **Quality** |

[Construction](coding.md) combines 50% W, 30% P and 20% appearance. For a generator with a **fixed untextured reference guide**, [video overall](video.md#score-and-aggregate) combines 70% mean Task, 20% pooled Fidelity and 10% mean Quality. Direct and agent-guided runs report their applicable measures separately. A high Task score alone cannot establish guide fidelity.

A pass earns 100, a failure 0 and an unresolved observation 50. For W, P and Task, report the lower and upper values obtained by assigning unresolved checks 0 and 100. Coverage is the resolved share of applicable weight. Missing videos stay outside the mean. Disclose the number observed.

## Settings and events

The [evaluation index](https://huggingface.co/datasets/YiMu-VidGen/CodeWorld-Bench/blob/main/evaluation/inventory.json) (`data/evaluation/inventory.json`) follows Appendix A, Tables 14–15. It also records the SHA-256 checksum of the source report. Run the following command for one example.

```sh
python -m cwbench inventory data --setting SP-FB-01
```

| Scope | Count | Selection |
| --- | ---: | --- |
| Full rubric | 284 | 98 camera, 141 primary and 45 calibration checks |
| Construction | 239 | Camera and primary checks before applicability filters |
| Video Task | 283 | Omit the billiard relay (`P13/R03`). The opening (`C01`) has half weight. |
| Primary video checks | 140 | Primary checks after the relay exclusion |
| Primary events after the opening | 138 | Exclude the two time-zero soccer checks. These events span 36 settings in 35 scenes. |
| Aligned windows | 132 | Task and guide content have the same planned observation window. |

**All-event completion** (Appendix O) asks whether every eligible event in a setting passes. A single failure gives F. With no failure, an unresolved item gives U. Only an all-pass sequence earns P. The pass rate is the share of eligible sequences marked P. Settings without eligible events return `null`. For construction this diagnostic uses W, and for video it uses Task. The 132 aligned events are a separate subset.

**Timing** includes every transition located in the guide. A video transition within ±1/12 second earns full credit. Unclear timing earns half, while absence or an offset beyond the tolerance earns zero. **Sync** uses only transitions located in both streams. The scorer returns `null` for an empty denominator. Content and Timing are each pooled over the relevant observations and receive equal weight in Fidelity.

## Paired comparisons

Use [one set of scored rows](video.md#paired-comparisons) per comparison. Direct receives the request and opening. Guidance adds the submitted guide and can change the prompt and conditioning. A gain therefore describes the complete change in inputs.

1. For each generator and setting, average the available agent guides of a single rendering type. Subtract the matched Direct score.
2. Average generators within a setting and then weight settings equally. The same agents and guide files must appear for each generator within a setting.
3. Resample the 48 scenes with replacement 10,000 times for the complete panel. Keep both access settings together when their shared scene is sampled. Report the 2.5th and 97.5th percentiles of the paired gains. The default seed is `20261213`.

The report compares **Kling v4, Seedance 2.5, Wan 3.0 and MiniMax H3** in the primary panel. Adding **LynnReal-Omni and Cosmos 3 Super** gives all six generators that support Direct. Both panels use 421 programs from nine agents across 49 settings. The comparison of rankings in §6.3 uses a separate intersection of 39 scenes, nine agents and ten generators.

| Measure and evaluation panel | Direct | Untextured agent guide | Untextured reference guide |
| --- | ---: | ---: | ---: |
| Mean Task, six generators and 49 settings | 46.62 | 71.79 | 83.6 |
| All-event pass rate, six generators and 36 settings | 7.41% | 32.55% | 45.37% |

The Task gain was **25.17 points** (95% CI 21.46–28.80). The all-event pass rate rose by **25.15 percentage points** (17.48–32.83), computed before rounding. See §§6.1–6.3 and Tables 5, 7, 8 and 68. The three examples reproduce individual saved scores. The full study requires separate model outputs and assessments.

## Reproducibility

The study evaluated 12 coding configurations on all 49 settings and ten generators on common untextured reference guides. This repository contains the scoring code. The [Hugging Face dataset](https://huggingface.co/datasets/YiMu-VidGen/CodeWorld-Bench) supplies the requests, opening frames and fixed guides. The original recordings, author programs, private interventions and historical result archive remain separate. The [standard replay](coding.md) samples at 24 Hz. Some contact decisions in Appendix C also used validated 480 Hz replay. Report unresolved evidence when the supplied trajectory cannot establish a contact.

Use `white` for untextured, `texture` for textured and `direct` for a request without a guide. Retain actual prompts, provider transformations, system versions, budgets and retries. The [quality anchors](quality.md) remain fixed across comparisons. Raw measurements and automated judgments can change when readers or backends change.
