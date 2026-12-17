# Linked stage: pairing, shared stage view, takeover, numpad

Status: draft for approval. Nothing here is built yet.

## Why

The Mac Studio (main) has no spare video output, and the church would rather not buy a cable. The stage laptop already has the singers' monitor attached. So the laptop must be able to show the main computer's stage screen, and the person at the laptop must be able to run the service from there: singers ask them to change things, and they step in when the main operator is distracted or misses a scene change. Singers are not always comfortable with the numpad in the moment.

Mostly there is one main computer (Mac Studio). Only on an English service is another main computer (Windows PC) used, one at a time. Nobody should have to fix connections during a service.

## Goals

1. **Auto-pair on opening.** When FreeShow opens on the laptop it connects to a computer it has paired with before. If it cannot, it says so clearly.
2. **Songs and projects the same on every computer**, and a check that proves it.
3. **Main stage view on the laptop**, inside FreeShow (no browser), live, with video.
4. **Quick takeover**: one press to control the main screen from the laptop, one press to give it back.
5. **Numpad on either computer.**
6. The laptop can show either the main computer's own stage screen or its own stanza view, and the operator chooses which.

## Non-goals

- Sharing the whole main screen or the LED output. Only the stage monitor.
- Sharing videos, images and audio files, outputs, styles, stage layouts or settings (as today).
- Three or more computers controlling at once. One main computer at a time, as today.
- A server in the cloud. Everything stays on the local network.

## Anti-goals (a failure even if it technically works)

- Needing a browser, or typing an IP address or code during a service.
- A silent failure: the stage going quiet without anyone being told.
- A takeover that is easy to press by accident, or hard to give back.
- Two operators changing the main screen at the same moment and nobody knowing who is in control.

## What exists (this branch, 1.6.8-faith.6)

- Linked computers: songs and projects sync both ways, the laptop follows the main computer's live stanza, saved computers and a Switch button, automatic reconnect after a dropped link.
- Stanza buttons and the stanza view, the `/stanza` and `/numpad` pages, and the numpad hotkeys.
- The main computer already serves stage layouts as a web page, with live video frames.

## Approaches considered

For the shared stage view:

- **A. A FreeShow window that opens the main computer's own stage page.** Exact copy of what the main stage screen would show, live and with video; reuses what exists. Needs a stage layout set up on the main computer. **Chosen.**
- **B. A video stream of the main's stage window.** Copies any screen exactly, but heavy, and a lot to build and keep stable. Not chosen.
- **C. The laptop builds the stage view from the shared lyrics.** This is today's behaviour; it can differ from the main's layout. **Kept as the second mode**, because the operator wants to choose which one the singers see, and to use the stanza view.

The order of work (one piece at a time, each tested before the next): 1 auto-pair, 2 sync check, 3 stage view, 4 takeover, 5 numpad.

## Decisions

Only what the user said is marked as theirs. Everything else is a proposal.

**Theirs**
- Pairing must be generic, not "upstairs/downstairs": the English service is the occasional case.
- On opening, FreeShow should connect by itself or show that pairing is not done.
- The laptop gets the main stage view (A) and can also use its own stanza view (C), chosen by the operator.
- The stage view must not depend on a browser.

**Proposals (my calls, correct any)**
- **Auto-pair:** try saved computers, last used first, connect to the first that answers. If none answers, show a "not paired" notice on the laptop listing the computers it tried. If two answer, last used wins, and Switch changes it in one press.
- **Finding computers without typing an address:** look for main computers by name on the network. Unconfirmed that this works on the church network; the existing saved address stays as the fallback.
- **Stage view mode:** a switch on the laptop between "Main computer's stage screen" and "Own stanza view". The choice is remembered per computer.
- **Takeover:** one press makes the laptop the one that controls the main screen; the main computer shows who is in control; one press gives it back. While the laptop is in control the main operator is told, and sees it at once. Nobody is locked out: either can take it back with one press.
- **Control indicator:** both computers always show who is in control, and singer requests alert the operator in control.
- **If the link drops during a takeover:** the main computer keeps what it shows and takes control back after the link has been lost for a short time.
- **Numpad:** a setting says which computer a numpad drives: this one, the main one, or the one that is in control.

## Constraints

- Same FreeShow version on all linked computers; no automatic updates.
- Works on Mac (Apple silicon) and Windows; the Windows build has not been run yet.
- Local network only; the main computer's firewall must allow FreeShow.

## Left to the builder

- How the laptop window loads the main stage page and keeps video running.
- The exact network discovery method, with the saved address as the fallback.
- Where the takeover and mode buttons sit in the interface.
- How "in control" is carried between computers and survives a reconnect.
- The sync check: tests that show songs and projects reach the same state after edits, deletes and a computer being off.
