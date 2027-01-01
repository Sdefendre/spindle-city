# Boston first-frame recovery

The before and after captures use the same Boston start menu after a real `WEBGL_lose_context` loss during the first visible scene draw. Desktop uses the High preset with HDR, shadows and a 900 m view. Touch emulation uses the Mobile preset with its direct render path.

| Browser | Before | After |
| --- | --- | --- |
| Desktop at 1280×800 | [Blank city with Start enabled](before/desktop.png) | [Visible city with Start enabled after restore](after/desktop.png) |
| Touch at 390×844 | [Blank city with Start enabled](before/mobile.png) | [Visible city with Start enabled after restore](after/mobile.png) |

During the same fault on the candidate, both Start buttons stay disabled while the browser restores the context. [Desktop while waiting](after/desktop-waiting.png) · [Touch while waiting](after/mobile-waiting.png)

The silent after clips continue through walking up to Avery and asking a question. An audio analyser heard the authored greeting, conversation opener and typed food reply in both runs. The browser routed audio to a silent test sink.

- Desktop · [Before](before/desktop.webm) · [After](after/desktop.webm)
- Touch · [Before](before/mobile.webm) · [After](after/mobile.webm)

A first-frame loss can invalidate an asynchronous exposure read. Early prototypes produced an invalid-operation error after rapid repeat loss. The retained version starts exposure sampling after the first city frame and rebuilds the meter and filtered HDR environment after restoration. A browser that never restores can immediately retry the same city URL.
