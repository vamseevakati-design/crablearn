# Student & educator workspace + live classroom

## Workspace redesign

Signed-in students and educators now use a dedicated BigBlueButton-inspired workspace instead of the old stacked phone-frame layout.

- Left navigation sidebar: Classes, Classroom, Schedule, History, Security; user card, sign out, and main website link.
- One top bar with the current page title, role/month chip, and push-notification bell (no repeated brand bars, fake browser chrome, duplicated tabs, or mobile bottom tabs).
- **Classes** dashboard:
  - Welcome hero with Open classroom / Schedule a class actions
  - Upcoming, pending, eligible, and mapped-people stats
  - Upcoming class list with join controls, or a clean empty state
  - Quick actions and an "Inside the classroom" feature overview
- **Classroom** screen: upcoming sessions + instant-room launcher for the mapped student/educator.
- **Schedule** screen: the existing scheduler inside a clean two-column layout with saved sessions and join buttons.
- **History** and **Security** screens: same data and actions, restyled for the workspace shell.
- Fully responsive: horizontal navigation on mobile, stacked cards, no horizontal overflow at 390px.

The code lives in `renderWorkspaceV2()` in `src/App.jsx` and `src/workspace.css`. Only signed-in student/educator roles use this shell; admin, accounts, supervisor, and login pages are unchanged.

## Classroom (BigBlueButton-style) features

The existing Junnu live classroom now has a modern dark-blue classroom UI and working collaboration controls (in addition to existing camera, microphone, screen sharing, backgrounds, whiteboard/notes, file sharing, chat, and presentation):

- **Participants panel**: count in the header; local user marked You with role and presenter state; remote participants appear as they join; hand-raised state shown.
- **Raise hand**: toggles state, sends a `hand` signal over the existing Junnu signaling channel, highlights the participant's video and self preview, announces "X raised a hand", and shows in the participant list. Lowering the hand clears it.
- **Reactions**: quick picker (👍 👏 ❤️ 😂 🎉 🙋) sends a `reaction` signal; animated reaction bursts show for everyone and expire automatically.
- **Chat**: existing chat now sits in a dark sidebar that works alongside the new panels.
- **Media dock**: camera, mic, screen sharing, background, notes, and a clearly visible Leave control restyled in BigBlueButton-style dark controls.
- The header shows a live indicator, class title, and connection status. Removed dead placeholder buttons (People/Raise/React/View/More are no longer no-ops).
- Large LiveKit rooms keep their existing `JunnuLargeRoom` controls and gain the matching header styling.

### Signals used

The new features reuse the existing Junnu room signaling (`sendSignal("*", type, data)` / `handleMessage`):

- `hand`: `{ raised: boolean, name }`
- `reaction`: `{ emoji, name }`

No server/database migration was needed. Existing chat/file signals are unchanged.

## Verification

- Local two-participant classroom test: student started an instant class; educator joined via the room link; both video tiles rendered; People count showed 2; educator raised a hand and student saw the hand badge and status announcement; chat delivered; raised hand appeared in both participant panels; reaction picker worked; no browser errors.
- Local workspace checks for both roles across Classes, Classroom, Schedule, History, Security; mobile 390px width had zero horizontal overflow; Security status loaded with a valid session.
- Production verification is performed after deployment.
