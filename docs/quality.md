# Visual quality

Q describes the delivered video within the requested duration. It uses fixed calibration statistics from the 490 videos generated with untextured reference guides. Keep those anchors unchanged when evaluating new systems. It does not measure task correctness or establish human preference.

## Replay a saved measurement

From the repository root, set `DATA` to the dataset directory. The following calculation uses only Python's standard library.

```sh
python -m cwbench.quality score \
  --anchors "$DATA/evaluation/anchors.json" \
  --input "$DATA/examples/SP-FB-01/quality.json"
```

The input is a JSON object with six numeric fields, either at the top level or under `raw`. The command recomputes Q from the measurements. It does not read pixels. When importing readings for an evaluation, check the setting, SHA-256 of the exact video, requested ticks and native fps against the measurement record.

| Field | Raw measurement | Weight |
|---|---|---:|
| `musiq` | MUSIQ-SPAQ mean over sampled frames | 40% |
| `technical` | DOVER++ technical branch, without display scaling | 20% |
| `aesthetic` | DOVER++ aesthetic branch | 20% |
| `brisque` | Mean OpenCV LIVE BRISQUE | 1/15 |
| `blur` | Mean FFmpeg blur reading | 1/15 |
| `residual` | Mean visible motion-compensated RGB error | 1/15 |

Keep MUSIQ unchanged. For each remaining observation `x`, use `median_M + IQR_M × tanh(sign × (x − median) / IQR)`. The two DOVER++ signs are positive and the last three signs are negative. Compute the weighted sum per video, then average across settings. The scorer checks the original calibration and rejects incomplete measurements.

## Measure a new video

The optional measurement command uses three local Python environments, FFmpeg and ffprobe. Model weights and upstream code are separate downloads. Obtain authorized copies from the following sources and review their terms before use. Store the weights outside the repository.

* Set `BRISQUE` to the directory containing `brisque_model_live.yml` and `brisque_range_live.yml` from [OpenCV contrib](https://github.com/opencv/opencv_contrib/tree/d943e1d61c8bc556a13783e1546ee7c1a9e0b1cf/modules/quality/samples).
* Set `MUSIQ` to the extracted [Google MUSIQ SPAQ v1 SavedModel](https://tfhub.dev/google/musiq/spaq/1) directory. Its root contains `saved_model.pb` and `variables/`.
* Set `DOVER` to a clean [DOVER checkout](https://github.com/VQAssessment/DOVER/tree/f1ddc96215bc7fbcf8f315c65d47905f339c3419) at commit `f1ddc96215bc7fbcf8f315c65d47905f339c3419` and `DOVER_CKPT` to [DOVER_plus_plus.pth](https://huggingface.co/teowu/DOVER/blob/841d2f90f8ed5e30e7d60213fd6b4354fd56b06c/DOVER_plus_plus.pth). See the [upstream license](https://github.com/VQAssessment/DOVER/blob/f1ddc96215bc7fbcf8f315c65d47905f339c3419/LICENSE). Keep the checkpoint outside the checkout. The worker uses the official architecture and sampling functions and decodes frames with PyAV.

These are the reference package versions for the three worker processes on Apple silicon. FFmpeg 8.0.1 was used for the examples. Run these commands from a shell with the corresponding Python interpreters available.

```sh
python3.11 -m venv .native
.native/bin/python -m pip install numpy==2.2.6 opencv-contrib-python-headless==4.12.0.88
python3.12 -m venv .musiq
.musiq/bin/python -m pip install tensorflow==2.19.1 numpy==2.1.3 pillow==13.0.0
python3.13 -m venv .dover
.dover/bin/python -m pip install torch==2.8.0 torchvision==0.23.0 numpy==2.3.3 \
  av==19.1.0 PyYAML==6.0.5 timm==0.9.16 einops==0.8.2 Pillow==11.3.0 \
  huggingface-hub==0.34.4 safetensors==0.8.0
```

Use the exact setting ID and its `clock.frames` in `metadata.json`. For the soccer example this is 144 ticks at 24 Hz. The example measurements used Apple MPS. Use `--device cpu` or `--device cuda` for other systems. Hardware, library versions and decoders can affect the measurements.

```sh
python -m cwbench.quality measure \
  --video "$DATA/examples/SP-FB-01/film.mp4" --setting SP-FB-01 --ticks 144 \
  --anchors "$DATA/evaluation/anchors.json" \
  --native-python .native/bin/python --brisque-dir "$BRISQUE" \
  --musiq-python .musiq/bin/python --musiq-model "$MUSIQ" \
  --dover-python .dover/bin/python --dover-repo "$DOVER" \
  --dover-checkpoint "$DOVER_CKPT" --device mps > measured.json
```

The command verifies the file digests of the predictor weights and checks the DOVER checkout before importing it. Use trusted local media and dependencies. Give the original 24 or 30 fps video with a regular zero-based clock and landscape aspect ratio close to 16:9. Extra frames beyond the requested window do not extend the evaluation.

MUSIQ and BRISQUE sample one frame nearest each bin center using as many equal bins as the duration in seconds rounded up. MUSIQ uses area scaling to width 512. BRISQUE retains the native resolution. DOVER++ uses the setting-specific seed and `val-l1080p` sampling on native frames. Blur uses presentation times spaced at least 0.2499 s apart. Residual uses 16 adjacent pairs and bidirectional flow at 320 × 180. At least 12 pairs must have adequate visible coverage, with one or more in every quarter. A failed measurement leaves Q unavailable.
