<p align="center">
<a href="https://github.com/YiMu-VidGen" title="Explore the YiMu video generation series"><picture>
  <source media="(max-width: 600px) and (prefers-reduced-motion: reduce)" srcset="docs/assets/stadium-compact-still.svg">
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/assets/stadium-still.svg">
  <source media="(max-width: 600px)" srcset="docs/assets/stadium-compact.svg">
  <img src="docs/assets/stadium.svg" width="100%" alt="CodeWorld-Bench · YiMu Video Generation Series — Follow an event from scene code to the camera view and final video. 48 scenes, 49 settings, 98 reference guides and 3 examples.">
</picture></a>
</p>

<p align="center">
  <a href="#quick-start"><img src="docs/assets/start.png" alt="Quick start" width="136"></a>
  <a href="https://huggingface.co/datasets/Yqy6/CodeWorld-Bench"><img src="docs/assets/dataset.png" alt="Dataset" width="122"></a>
  <a href="#results"><img src="docs/assets/results.png" alt="Results" width="136"></a>
  <a href="docs/protocol.md"><img src="docs/assets/docs.png" alt="Protocol" width="122"></a>
</p>

**Where did the pass go?** Did the program skip it, did the camera miss it, or did the video model drop it? **CodeWorld-Bench** follows the same action through all three stages.

## Examples

Each four-second clip pairs a **GPT-6.2 Astra** 3D scene rendered without textures (top) with the **Seedance 2.5** video it guided (bottom). Open a pair to inspect the full example.

<p align="center">
  <a href="https://huggingface.co/datasets/Yqy6/CodeWorld-Bench/tree/main/examples/SP-FB-01"><picture><source media="(prefers-reduced-motion: reduce)" srcset="docs/assets/soccer-still.webp"><img src="docs/assets/soccer.webp" width="228" alt="SP-FB-01 — Soccer attack, 1.25–5.25 s. Follow the two passes and the shot."></picture></a>
  <a href="https://huggingface.co/datasets/Yqy6/CodeWorld-Bench/tree/main/examples/CAM-004"><picture><source media="(prefers-reduced-motion: reduce)" srcset="docs/assets/restaurant-still.webp"><img src="docs/assets/restaurant.webp" width="228" alt="CAM-004 — Restaurant, 0.75–4.75 s. Count the chair seats that pass overhead."></picture></a>
  <a href="https://huggingface.co/datasets/Yqy6/CodeWorld-Bench/tree/main/examples/UE50-046-A"><picture><source media="(prefers-reduced-motion: reduce)" srcset="docs/assets/entry-still.webp"><img src="docs/assets/entry.webp" width="228" alt="UE50-046-A — Card access, 3.50–7.50 s. Check when the reader turns green and the door opens."></picture></a>
</p>

<details>
<summary>View the three tasks and replay files</summary>

| Setting | Task duration | What to watch |
| --- | ---: | --- |
| [SP-FB-01](https://huggingface.co/datasets/Yqy6/CodeWorld-Bench/tree/main/examples/SP-FB-01) | 6 s | Track the ball through two passes and a shot. |
| [CAM-004](https://huggingface.co/datasets/Yqy6/CodeWorld-Bench/tree/main/examples/CAM-004) | 14.75 s | Count the four chairs overhead. The full task also asks for a reverse view. |
| [UE50-046-A](https://huggingface.co/datasets/Yqy6/CodeWorld-Bench/tree/main/examples/UE50-046-A) | 12 s | Compare two card presentations with the green light and door motion. |

Each example includes an executable Three.js scene, the original untextured render, a textured render, the exact prompt, a video and saved automated assessments. The previews use every third frame from the original 24 fps files and play at the original speed. Use the original files for scoring.

</details>

## Quick start

Use **Python 3.11+**, **FFmpeg** and **ffprobe**. Run these commands from the repository root. Both repositories are private. Sign in with an authorized Hugging Face account, or skip `hf auth login` if you already set `HF_TOKEN`.

```sh
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
hf auth login
python -m cwbench download data --examples
python -m cwbench verify data --examples
python -m cwbench inventory data --setting SP-FB-01
python -m cwbench example data example-run
```

The offline replay decodes the media, prepares blind evidence and checks the original scores against saved decisions and quality measurements. Inspect `example-run/summary.json` and each setting’s `replayed.json`. Use a fresh output directory for every replay.

For evaluation inputs alone, omit `--examples` from both data commands and skip the last command. The CLI pins the [dataset](https://huggingface.co/datasets/Yqy6/CodeWorld-Bench) to a verified revision. [Browse all 49 settings](https://huggingface.co/datasets/Yqy6/CodeWorld-Bench/blob/main/evaluation/inventory.json) or run `python -m unittest discover -s tests -v` to test the tools.

## Results

<p align="center">
  <a href="docs/protocol.md#paired-comparisons"><img src="docs/assets/task.svg" width="100%" alt="Mean Task across six generators. Direct 46.62, untextured agent guide 71.79, untextured reference guide 83.6."></a>
</p>

Across the **six generators** that support Direct, an untextured agent guide raised mean Task by **25.17 points** (95% CI 21.46–28.80). This amounts to 68% of the gain with a reference guide. The primary **four-generator** comparison yielded **+25.55** (21.55–29.60). Prompting and conditioning also changed between runs.

**Which generator leads depends on who plans the shot.** On 39 matched scenes, SolarRenderer led with untextured reference guides and with guides from two of nine agents. Kling v4 led with five agents and Seedance 2.5 with two.

*Technical report, §§6.1 and 6.3, Tables 5, 7, 8, 10 and 38. The three examples above illustrate the workflow. The study figures use the full evaluation panels.*

## Evaluation

| Track | Inputs | What to measure |
| --- | --- | --- |
| [Scene construction](docs/coding.md) | Request, opening frame and Three.js runtime | Which actions run, which the camera shows and how the guide looks |
| [Fixed guide](docs/video.md) | Prompt, opening frame and a common reference guide | Task satisfaction, guide fidelity and visual quality |
| [End to end](docs/video.md#paired-comparisons) | Matched settings with an agent guide and with Direct | Task gain and the share of videos that pass every primary event after the opening |

[![Construction uses 50% execution, 30% projection and 20% appearance. Overall video score uses 70% Task, 20% fidelity and 10% quality for fixed untextured reference guides only.](docs/assets/score.svg)](docs/protocol.md#scores)

[Build a scene](docs/coding.md) · [Export a request](docs/video.md#export-a-request) · [Judge a video](docs/video.md#obtain-independent-readings) · [Measure quality](docs/quality.md) · [Compare systems](docs/video.md#paired-comparisons)

### Figure 1

![An event is executed in the program, observed through the camera and assessed in the final video.](docs/assets/overview.jpg)

*Figure 1 from CodeWorld-Bench. The scenes are AI-generated illustrations.* **Task satisfaction** compares a video with the request. **Guide fidelity** compares it with the rendered guide. A video can faithfully reproduce an error in the guide.

## Report and access

<img src="docs/assets/mark.png" width="22" height="22" align="absmiddle" alt=""> **CodeWorld-Bench** · Technical report · Huawei Research and CUHK MMLab

[Evaluation protocol](docs/protocol.md) · [Citation](CITATION.cff) · [Dataset card](https://huggingface.co/datasets/Yqy6/CodeWorld-Bench)

Give each model only its exported request. Isolate submitted code from credentials. Keep blind keys, assessment definitions and examples outside the generation environment. The optional online reader sends evidence to a paid service only when you explicitly run `judge`.

This private kit contains the evaluation tools, inputs and three worked examples. Source recordings, reference programs, hidden interventions, third-party checkpoints and the full experiment archive remain outside the release.

---

<p align="center">
  <a href="https://github.com/YiMu-VidGen" title="YiMu Video Generation Series"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/assets/yimu_wordmark_dark.svg"><img src="docs/assets/yimu_wordmark.svg" width="76" align="absmiddle" alt="YiMu"></picture></a>
  &ensp; <a href="https://huggingface.co/datasets/Yqy6/CodeWorld-Bench">Dataset&nbsp;and&nbsp;access&nbsp;terms</a> &ensp;
  <a href="LICENSE">Code&nbsp;license</a>&nbsp;&nbsp;&nbsp;&nbsp;<a href="cwbench/runtime/runtime_tool/runtime/vendor/LICENSE.txt">Three.js&nbsp;license</a>
</p>
