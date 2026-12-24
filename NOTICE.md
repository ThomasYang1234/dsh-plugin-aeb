# Sources and acknowledgements

The DeepSeek Harness adapter is an independent plugin. The upstream implementation of [Adaptive Experience Binding](https://github.com/ThomasYang1234/AEB/tree/58230d0b32348fbc971c3f32f3b880bad8596540) is bundled at `vendor/AEB`. This distribution includes the unmodified `aeb` and `configs` trees, README and license files at that revision. The calibration and task-specific adaptation live outside those trees.

- AEB is copyright 2026 ThomasYang1234 and is distributed under the [MIT license](vendor/AEB/LICENSE).
- The upstream [trajectory helpers](vendor/AEB/aeb/campaign/trajectory_helpers.py) include code adapted from ReasoningBank, copyright 2026 Google LLC, under [Apache License 2.0](vendor/AEB/LICENSES/Apache-2.0.txt).
- [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) is installed separately. The adapter and AEB Studio app were verified against the running `@deepseek-ai/dsh@0.3.0-rc.5` Desktop profile. No DSH distribution, private store, model weights, credentials or benchmark data are included. The AEB Studio icon is original artwork drawn for this plugin.

## Citation

Boan Yang, Leming Shen and Yuanqing Zheng. [How Should Experience Act? Adaptive Experience Binding for Agent Self-Evolution](https://arxiv.org/abs/2612.33228). ICLR 2027. See the [upstream README](vendor/AEB/README.md#citation) for BibTeX.
