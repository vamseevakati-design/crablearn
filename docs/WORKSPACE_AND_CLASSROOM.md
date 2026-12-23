# Student & educator workspace + live classroom

## Workspace redesign

Signed-in students and educators now use a dedicated BigBlueButton-inspired workspace instead of the old stacked phone-frame layout.

- Left navigation sidebar: Classes, Classroom, History, Security; educators also see Schedule. Students do not get a schedule option. User card, sign out, and main website link.
- One top bar with the current page title, role/month chip, and push-notification bell (no repeated brand bars, fake browser chrome, duplicated tabs, or mobile bottom tabs).
- **Classes** dashboard:
  - Welcome hero with Open classroom; educators also get Schedule a class. Students get Join a class.
  - Upcoming, pending, eligible, and mapped-people stats
  - Upcoming class list with join controls, or a clean empty state
  - Quick actions and an "Inside the classroom" feature overview
- **Classroom** screen: educators start an instant room or join a scheduled session. Students only see Join instant live class and Join scheduled class, each labeled with educator - subject, after the educator starts or schedules that class.
- **Schedule** screen: educators and supervisors set class details. Students cannot open this screen.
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

## BigBlueButton-style meeting room

Starting an instant or scheduled class now opens a full-screen dark meeting room modelled on BigBlueButton (see `src/meeting.css` and `JunnuRoom.jsx`):

- **Far-left icon rail:** profile, participants (with live count), chat, whiteboard, shared files, settings.
- **Left panel:** defaults to **Profile settings** on desktop — avatar/name, Available/Away/Do not disturb status, microphone and webcam switches, virtual background, a red **Stop sharing webcam** button, copy invite link, and leave. Participants, chat, and shared files reuse this panel from the rail. On mobile the panel starts closed and opens as an overlay.
- **Top bar:** Live indicator + connection status on the left, class title in the centre, meeting options and red **Leave** button on the right.
- **Webcam strip + whiteboard stage:** the default view has small webcam tiles across the top (participants plus You) and a large white presentation/whiteboard canvas underneath.
- **Right annotation toolbar:** undo/redo, pen, highlighter, eraser, text, sticky note, line, box, circle, laser, and five ink colours.
- **Slide footer:** background style, brush size, Clear, Make clear, previous/next slide, + Slide, Save to class, PNG and PDF export.
- **Bottom dock:** round mic, camera, screen-share, reactions and raise-hand controls; bottom-right switches between **Whiteboard** and **Video gallery** layouts.
- **Video gallery:** full-size remote videos and self preview using the existing Junnu WebRTC streams.

All prior collaboration features remain: live video/audio, screen sharing, shared whiteboard, chat with replies/reactions/files, participants, raised hands and reactions. The profile panel, rail, topbar, stage, toolbar, footer, and bottom dock were verified with two live participants at 1440×960.
