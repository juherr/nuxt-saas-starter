# Third-party notices

This project copies and adapts code from the third-party projects below. Each copied file starts
with a header naming its source, `Adapted from <project>@<sha> (MIT)`, and `REUSE.toml` lists the
upstream copyright for it.

## nuxt-ui-templates/saas

- Source: <https://github.com/nuxt-ui-templates/saas>
- Copied at: [`0b1ddce344cd89fd1be88dde6291e55f9f4ff8ff`](https://github.com/nuxt-ui-templates/saas/tree/0b1ddce344cd89fd1be88dde6291e55f9f4ff8ff)
- Why a copy and not a Nuxt layer: [#70](https://github.com/juherr/nuxt-saas-starter/issues/70),
  roadmap in [#10](https://github.com/juherr/nuxt-saas-starter/issues/10).
- Files:
  - `app/layouts/components/AppHeader.vue`, from `app/components/AppHeader.vue`
  - `app/layouts/components/AppFooter.vue`, from `app/components/AppFooter.vue`
  - `app/pages/index.vue`, from `app/pages/index.vue` (copy from `content/0.index.yml`, rewritten in
    `app/pages/index.json`)
  - `app/components/HeroBackground.vue`, from `app/components/HeroBackground.vue`
  - `app/pages/pricing/index.vue`: layout only, from `app/pages/pricing.vue` (plans come from
    `PLAN_TIERS`)
  - `app/components/OgImage/Saas.takumi.vue`, from `app/components/OgImage/Saas.takumi.vue`

To take a later upstream change, diff the upstream files between the SHA above and the new one,
apply what fits by hand, then update the SHA here and in each copied file's header.

```text
MIT License

Copyright (c) 2025 Nuxt UI Templates

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```
