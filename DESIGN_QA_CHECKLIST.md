# Kairos Design QA Checklist
## Release branch: `release-v2`

Run this checklist for every UI change before committing.

### 1. Sidebar contrast and dark container (P0)
- [ ] The sidebar inner shell uses `rounded-[2.5rem]` (40px), `bg-gradient-to-b from-black via-zinc-950 to-[#18181B]`, and `border border-white/10`.
- [ ] The SVG noise grain overlay is present at exactly 15% opacity and does not block pointer interaction.
- [ ] Sidebar text remains readable in both light and dark application themes. Inactive items use `text-white/80 hover:bg-white/10 rounded-full`.
- [ ] The active item uses `bg-white/10 text-white border border-white/10` and a visible `#34D399` emerald indicator dot.
- [ ] Section headers (INTELLIGENCE, INTERNSHIPS, RECRUITMENT, ACCOUNT, WORKSPACE TOOLS) use `text-[10px] font-bold tracking-[0.2em] uppercase text-zinc-400`.
- [ ] Account identity and Sign out remain readable against the dark shell. Existing role filtering and navigation destinations are preserved.

### 2. Floating glass topbar
- [ ] The utility header is a floating `rounded-full` pill with `backdrop-blur-[20px] bg-white/75 border border-zinc-200/80 p-[1.5px] px-4 shadow-sm`.
- [ ] Header controls remain keyboard accessible, visible, and functional.

### 3. Student Overview hero
- [ ] The dark hero shell uses `rounded-[2.5rem]` (40px) and a dark gradient with a sufficiently deep top-left stop for crisp eyebrow contrast.
- [ ] The `KAIROS / WORKSPACE` eyebrow uses `text-[#34D399] text-[10px] font-bold tracking-[0.2em] uppercase`.
- [ ] The oversized `KAIROS` watermark uses `blur-[2px] opacity-[0.03]` and remains decorative (`aria-hidden`).

### 4. MY WORK / Report requirements
- [ ] The complete two-column section is enclosed by `rounded-[2.5rem] bg-[#F4F4F5] border border-zinc-200/80 p-8`.
- [ ] The empty “You’re all caught up” state is contained in an elevated white card using `bg-white rounded-[1.5rem] border border-zinc-100 p-8 shadow-sm`.
- [ ] Loading, error, and populated report states remain inside the same card without changing report behavior.

### 5. Regression and commit checks
- [ ] Verify desktop and mobile layouts, including collapsed and expanded sidebar states.
- [ ] Verify contrast in both light and dark themes and confirm focus-visible states.
- [ ] Confirm all existing routes, role-based visibility, sign-out, and header controls still work.
- [ ] Run the project's lint, type-check, and production build commands before merge; record any pre-existing failures.
- [ ] Commit all UI fixes and this checklist directly to `release-v2`. Never commit these changes to `main` or `release-v1`.
