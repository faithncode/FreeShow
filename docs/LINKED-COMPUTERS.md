# Linked computers: Mac Studio + stage laptop

Two FreeShow computers on the same network share songs and projects, and the stage laptop can follow the stanza that is live on the Mac Studio.

```
Mac Studio (main) ── ATEM ── LED wall / lower thirds
     │  same network
Laptop (linked) ──── stage monitor
     │
Phones ───────────── http://<laptop IP>:5511/stanza
```

## Set up (once)

Install the same FreeShow version on both computers. It must be a version that has "Linked computer" in the settings.

**Mac Studio**

1. Settings > Connection > Linked computer > This computer: **Main computer**.
2. Note the IP address and the code. If macOS asks to allow incoming connections or local network access, choose **Allow**.
3. Leave "Follow the slides of the other computer" **off**.

**Laptop**

1. Settings > Connection > Linked computer > This computer: **Connect to the main computer**.
2. Enter the IP address and code, then turn on **Link**.
3. Set up the stage monitor: one normal output (it can be hidden) and one stage output with your stage layout on the monitor. Screens and layouts are not shared, so this does not change the Mac Studio.

The first time, both computers make a backup before the songs are combined. Use cables if you can, and ask for a fixed (reserved) IP address for the Mac Studio so it never has to be typed again.

### More than one main computer (English service upstairs)

The stage laptop can be used with several main computers, one at a time.

1. On the laptop, link to the Mac Studio and press **Save this computer**. The pencil changes its name.
2. On the Windows PC, choose **Main computer** and note its address and code. Allow FreeShow in the Windows firewall for private networks.
3. On the laptop, press **Another computer**, enter that address and code, turn on **Link** and press **Save this computer**.

After that, use **Switch** under the output preview, or **Connect** in the settings. It follows the new computer at once.

**Keep songs and projects the same** is set for each computer, and is off when another computer is added. Then only the songs it shows are copied to the laptop, and they never reach the Mac Studio. Turning it on for both combines the songs of both services on all three computers, also deleted ones.

The code is saved at once and stays the same until someone presses the refresh button next to it and confirms. After that the new code has to be entered once on the laptop. If the address changes, change it in the same place: the saved computer is updated. A reserved IP address avoids that.

### Connects by itself

When FreeShow opens on the laptop, it tries the computers it was paired with before (see **Save this computer**), the one used last first, and connects to the first that answers. If the one in use is off but another answers, it switches to that one. It keeps trying every 10 seconds until it is connected.

If none answers, a notice lists the computers it tried, with buttons to switch or open the settings. It goes away by itself when one is found. Nothing happens if the link is turned off.

### The stage monitor of the main computer on the laptop

While **Following** is on, the laptop's stage monitor is the main computer's: the stage layouts are copied from the main computer, and the stage output of the laptop shows the layout the main computer's stage monitor shows. When something is changed on the main computer (a layout, or which layout its stage monitor uses), the laptop changes with it. Layouts that only exist on the laptop are kept, and the laptop's screens stay its own. Only the layouts of the main computer go to the laptop, never the other way.

**Next unseen** is the same on both too: the laptop takes the furthest stanza the main computer has reached, also when it follows again after being run by hand or joins in the middle of a song.

**Following** off is the laptop's own control: it shows what the operator picks, and the main computer is not changed.

### Did it arrive

What is done on one computer for the other (a stanza, a numpad key, a message to the stage) is confirmed: **Received by (name)** shows in the link bar for a moment. If it did not arrive, or the link is down, a red **Not received by (name): check the link** shows and stays for 8 seconds, with a message in the corner. A popup also tells when the link is lost.

### Numpad

Under Settings > Connection > Numpad, **This numpad controls** sets what the keys do: this computer, the linked computer, or both. With one numpad on either computer, both can be run. The `/numpad` page on a phone works on the laptop as well: use the laptop's address.

## What is shared

| Shared both ways | Not shared |
| --- | --- |
| Songs: new, imported, edited, renamed, deleted | Other videos, images and audio files |
| Projects and project folders | Outputs, styles, stage layouts, settings |
| The live stanza, and singer requests | Backgrounds, overlays, timers |

- The newest change is used. Keep automatic date and time on for both computers.
- The same song on both becomes one song. The same title with different lyrics is kept as two songs, the second one with a number.
- Nobody has to send or tell anything: changes are sent at once, everything is compared again every 30 seconds, and what was changed while one computer was off is synced when it connects.
- A message shows when a song is added on the other computer. **Changes**, under the link bar, lists what was added, changed or removed, and when.
- Replaced and deleted songs are moved to **Replaced songs** in the FreeShow data folder.

### Pictures of presentations

The pictures and embedded fonts of presentations imported from PowerPoint or PDF are copied from the other computer when this one does not have them: when the computers connect, when a presentation is shared, and when it is opened or shown. Keep both computers open for a moment after importing. A file over 70 MB is not copied. If something could not be copied, a message names the presentation, and it is tried again the next time you open it.

## During the service

The bar under the output preview shows what the other computer has live.

- **Following**: this computer shows the same stanza as the other one. On by default on the laptop, off on the Mac Studio.
- Click **Following** on the laptop to run the stage by hand. Click it again to go back to the Mac Studio's stanza.
- Click **Sync** in the link bar to ask the other computer where it is: this computer takes its place in the song ("next unseen") and clears what the stage was holding. "Synced with ..." shows when it worked, and "Not received" when the other computer did not answer. While **Following** is on, "next unseen" is also taken from every update of the other computer.
- If you click a slide on the laptop while following, only the laptop changes. It joins again at the next Mac Studio slide.
- If the network is lost, the lyrics stay on the stage monitor and the laptop can be run by hand. It links again by itself.
- A popup tells the laptop when the link is lost, when **Following** is turned off, or when its output is locked. The first one closes by itself when the link is back. Escape closes it without clearing the screens. The Mac Studio only gets a short message.

### Message on the stage monitor

**Message to stage**, under the output preview, shows a text at the top of the stage monitor. The lyrics move down, so they are not covered. It is never on the main screen.

- It stays until **Hide** is pressed, or for 10, 30 or 60 seconds. Earlier messages can be shown again with one click.
- It is shown on the stage outputs of both linked computers and in browsers with a stage layout, and can be sent and hidden from both. The `/stanza` and `/numpad` pages do not show it.
- If the link is down, the laptop gets it when it's back, if it's still showing on the main computer.

### Stanza buttons

The **Stanzas** button at the bottom right of the slides opens large stanza buttons, like the `/stanza` phone page. **Slides**, in the same corner, goes back. This works on any computer: linked or not, following or not. The computer that connects to the main one opens with the stanza buttons, so someone sitting there can take over at once.

Each stanza is one button with its full text, however many slides it has. Slides in a row with the same numbered name ("Verse 1", "Verse 1") count as one stanza. Slides only called "Verse" stay separate, as they can be different verses: give them numbers to join them. A copied chorus has one button.

- First press: the stanza goes to **next unseen**. Pressing it again shows it **on stage**. The other computer gets an alert, and its main screen does not change.
- Play button: show that stanza on this computer's main output.
- A song that is not on the screen yet can be opened from the project. Its first press starts it on this computer.
- Bottom buttons: sync the stage with the main screen, show the stanza guide, next stanza.

### Labels and hotkeys of new songs

Quick lyrics, clipboard and text files use the same keys as the numpad and phones: **A** chorus, **S** intro, **B** bridge, **Q W E R T Y U I O P [ ]** for verse 1 to 12. Anything else (pre-chorus, tag) has the keys after the last verse.

- Labels can be written as `[Chorus]`, `Chorus`, `(Chorus)`, `CHORUS:` or `Pallavi`, with or without an empty line below.
- A hotkey can be above, next to or below the label: `Chorus <a>`. Without a label it gives one: `<a>` makes a chorus, `<s>` an intro.
- Labels without a hotkey only have one saved on the slides when **Auto assign shortcuts** is on in the quick lyrics options.

### Language and whole stanzas on the stage monitor

**Both / தமிழ் / Tanglish** at the top changes the text on the buttons. The options button next to it (also in Settings > Connection > **Stanza text**) has:

- **Stage monitor text**: "Whole stanza at a time" shows all the lines of the stanza. The stage monitor only changes at the next stanza, also while the Mac Studio goes through it two lines at a time. The next slide text becomes the next unseen stanza.
- **Next stanza on stage** follows the order of the song (its layout): a chorus that comes back is next again, in the next unseen box and with the next button. Going back to repeat something does not change what comes next.
- **Stage monitor language**: both, Tamil or Tanglish.
- **Show repeated stanzas, in the order of the song**: a verse or chorus that comes back gets its own button each time (on by default). Turn it off to have one button for each different stanza. The slides always have all of them.
- **Whole stanza on the main screen**: shows all the slides of a stanza as one, also when the song has two lines on each slide. Next and previous go to the next and previous stanza, and text that does not fit is made smaller. There is one switch for each output (also in Settings > Outputs). It works without linking, and the song itself is not changed.
- **Lines on each stanza button**: show only the first lines of each stanza, as many as you like. 0 shows all of it (two lines in the small list).
- **Mark what is on the main screen**: turn it off to hide the "Main screen" label and border on the stanza buttons. Next unseen and On stage are still marked.

These are only used on that computer, for all its stage layouts. The layouts themselves are not changed, and "As in the stage layout" goes back. The stage editor always shows the layout as it was made. A song with only one stanza still goes slide by slide.

With whole stanzas on the main screen:

- The stage monitor shows whole stanzas as well, also when its text is set to "As in the stage layout".
- If one output is still slide by slide (like lower thirds), next goes slide by slide for all of them, and the whole stanza stays until the next one.
- Slides belong together when they are in the same group, or are in a row with the same numbered name (like "Verse 1", "Verse 1"). Several slides only called "Verse" stay apart.
- The background and actions of the first slide of the stanza are used. Those on its other slides are not run when going stanza by stanza.

### Choose what a press does

Settings > Connection > **Picking a stanza**. Each computer has its own settings, and there is one choice for the first press and one for pressing the same stanza again:

| Choice | What happens |
| --- | --- |
| Put in next unseen | Waits in the next unseen box |
| Show on stage | Current on stage until the main screen gets there |
| On stage, then back | Current on stage for the number of seconds you set |
| Show on the main screen and stage | Changes the main output of that computer, and its stage monitor follows |
| Only alert the operator | Nothing changes on stage |
| Off | Pressing does nothing. The play buttons still work |

To change both screens by pressing a stanza twice: set **Pressing the same one again** to "Show on the main screen and stage".

Set it separately for the **stanza buttons**, the **numpad** and **phones**. **Picked on the linked computer** decides what this computer does when the other one picks a stanza: the same, or something else. It can never change the main screen.

For a numpad that shows a stanza for 7 seconds and a laptop that queues it first: set Numpad > First press to "On stage, then back" with 7 seconds, and leave the stanza buttons as they are.

The time the alert stays, and how long until the stage goes back by itself (0 = never), are set there too.

## Updates

This version never updates by itself and does not ask to, as the official FreeShow does not have these features. Install the same new version on both computers when you have one.

## First week

1. **Before Sunday**: link both, then check that a few songs and the project look right on the laptop. Keep the Word document ready as a fallback.
2. **Rehearsal**: run a full set from the Mac Studio. Pull the laptop's network cable once, to see that the lyrics stay.
3. **Sunday**: the laptop follows, with someone beside it who can click **Following** to take over. Keep Follow off on the Mac Studio, so nothing on the laptop can change the LED wall.
4. **After**: note every time someone had to take over. If there are few, the laptop can run alone, and the stage monitor can be cabled to the Mac Studio later.

## If it does not link

- **Can't reach the main computer**: same network? Guest Wi-Fi often blocks computers from each other. On the Mac Studio, allow FreeShow in System Settings > Network > Firewall, and Privacy & Security > Local Network on both.
- **Wrong code**: the code is on the main computer. It only changes when someone presses refresh there. After five wrong codes it waits a minute.
- **Another computer is already linked**: only one computer can be linked at a time.

## Arrangement bar

Above the slides of a song: its **groups**, and below them the order of the chosen **arrangement** (a layout).

- Click a group to add it at the end, or drag it to the place it should go.
- Drag in the arrangement to change the order. Remove one with ✕, or drag it up to the groups.
- **New arrangement** makes a copy to change, so the first one can stay as it is.
- The slides, main screen and stage monitor follow the arrangement.
- The list button next to the song name hides the bar.
- A stanza's key shows every time it comes. Pressing it goes to the next time after the current slide, or the closest earlier one if it does not come again.
- Pasted lyrics: a stanza written again (a capital letter or comma does not matter) is that same stanza again, with one group and one key. A repeated verse stays a verse; mark any one copy and all copies have the mark.
