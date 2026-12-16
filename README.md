# Brothforge Workshop · Shell

[简体中文](README.zh-CN.md)

`@brothforge/workshop-shell` · v1.1.0 for DeepSeek Harness (DSH) 0.3.0-rc.2.

Manage installed plugins and shared appearance from **Workshop** in the DSH sidebar. General lists Opening Animation, Mechanical Dial, Character Field and Desktop pet in that order when installed. The second tab appears when Meow-O registers its settings. No model or pet assets are bundled with the shell.

Install a visual plugin v1.0.1 through DSH to enable its bundled shell, or install the shell archive directly. If the profile already has v1.0.0 of the shell, update the shell manually through DSH. Visual plugins reuse the installed version. The optional `@local/meow-o-pet` v1.0.0 can be installed or removed independently and runs without a shell. Its model has separate, non-commercial terms.

## Build and install

```sh
npm ci
npm run build
npm test
npm pack
```

The archive contains the DSH Cordis patch, server entry, web client, icon and documentation. Add the resulting local archive through the DSH bundle manager in an isolated Profile. DSH supplies its own React and host APIs.

## Source configuration

Only configure release sources you trust and control. Do not use unverified manifest URLs or expose owner-managed source configuration to untrusted users.

The source IDs are `intro`, `dial`, `particles` and `pet`. The archive limit is 32 MiB for each visual plugin and 64 MiB for the pet. A source belongs to one module ID. Configure it in the shell plugin's Cordis patch config for a disposable test environment.

```yaml
sources:
  intro:
    archivePath: /absolute/path/to/brothforge-dsh-intro-1.0.1.tgz
    version: 1.0.1
  particles:
    manifestUrl: https://releases.example/particles/latest.json
```

A release manifest has exactly the information needed to locate and verify one intended package. `name` must match the catalog entry, `version` is SemVer, `archiveUrl` is an HTTPS URL or a relative reference, and `sha256` is the release archive's 64-digit SHA-256 hex digest. Local archives can also declare `sha256` in source config. Configured sources are optional and no URL is contacted by default. The configured manifest is the trust root for the checksum. DSH validates the expected package name and version on installation. The immutable cache avoids invalidating installed file dependencies when the source is moved.

The owner-only service is `brothforgeShell`. It exposes `suiteStatus()`, `setModuleEnabled({id,enabled})`, and `upgradeModule({id,targetVersion?})`. Updates only accept a source configured by the owner. Updates preserve original enablement. A DSH restart-required result is surfaced rather than presented as a live success.

The window protocol is `window.__BROTHFORGE_WORKSHOP_SHELL__` and its TypeScript contract ships as `./protocol`. Setup or teardown broadcasts `brothforge-workshop-shell:change`. Register settings with `registerSettings(id, {title, mount})` and cards with `registerCard(id, {title, description, action})`. The returned disposer removes the registration. A settings mount may return a cleanup. Dial geometry uses viewport CSS pixels. Settings show installed modules and controls supplied by active modules.

Build the three sibling plugin repositories (`dsh-brothforge-intro`, `dsh-brothforge-dial`, `dsh-brothforge-particles`) first, then run `npm run build` here and open `integration/preview.html` directly. The build generates the classic browser script under `dist/`. The file preview runs the built clients in memory, so it needs neither a local server nor network access. Switch a module off to stop it. Use its uninstall button if you also want to remove the package.

Pocket follows the opening and dial images from the authenticated Desktop Profile by default. Turn off Follow desktop images to keep a separate override on that Pocket browser. Append `?pocket` to the offline preview URL to try the controls with local preview state.

Pack the shell first. Run `node integration/stage-companion.mjs dist/brothforge-workshop-shell-1.1.0.tgz <companion-repo>...` to stage the same shell archive in each companion's distribution. Run `npm pack --pack-destination dist` in each companion repository. The first time a companion starts, it uses DSH's plugin manager to enable the shared shell. Once enabled, the shell stays available after individual companions are stopped or removed.

Rebuild the shell checkout to refresh its offline preview. Use `npm run preview` for the HTTP fixture and `npm run test:e2e` or `npm run test:chrome` for regression checks. The HTTP tests use actual archives and a mock DSH profile. The v1.0.2 upgrade is a synthetic test fixture.

## License

Software is MIT. Names, marks, and branded media have separate rights. See [LICENSE](LICENSE). The Workshop background track is included with its container metadata and cover removed. The bundled [Manrope fonts](licenses/Manrope-OFL.txt) retain their SIL Open Font License.

Bundled images, artwork, branding and audio are not covered by MIT. See the bilingual [bundled asset terms](NOTICE.md).
