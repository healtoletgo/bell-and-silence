# DRAFT: words Health changes (for Shawn to read; nothing here is in the files yet)

The build now reads other apps' mindful sessions on both phones and writes to Health Connect, so
`src/privacy.html`, `store/play/answers.md` and `store/apple/answers.md` are untrue for it. They must
change before this build goes to anyone outside testing.

## src/privacy.html: replace the "Apple Health" section and the second sentence under "Android"

Heading: **Apple Health and Health Connect**

> If you allow it, the app writes each session to Apple Health (iPhone, iPad) or Health Connect
> (Android) as mindful minutes, with the practice's name and your notes; Apple Health also gets your
> rating. If you allow reading, it reads the mindfulness sessions other apps saved there and shows
> them on Time. They are not added to your sessions, your exports or what your devices exchange, and
> they do not leave the phone. A report or a copy made after a failure says only whether this is
> allowed, how many sessions there are and from how many apps. Other apps you allow can read what
> this app wrote. You can turn either off in Health's settings or in Health Connect.

Under **Android**, remove: "The app does not use Health Connect or any other health data on the phone."

Under **Apple Watch**, "(and written to Apple Health, if you allowed it)" stays true.

## store/play/answers.md

| Page | Draft answer |
|---|---|
| Health | Stress management, relaxation, mental acuity. Not a medical device. Writes mindfulness sessions to Health Connect and, if the person allows, reads other apps' to show them on Time |
| Data safety | Unchanged: collects none, shares none (what is read stays on the phone) |

**Health apps declaration**, one justification each:

- `WRITE_MINDFULNESS`: "Each meditation the person plays is saved to Health Connect as a mindfulness session, if they choose it."
- `READ_MINDFULNESS`: "The app's Time line shows the person's whole mindfulness practice, including sessions saved by other apps. They are shown on the phone only, never stored, exported or sent."
- `READ_HEALTH_DATA_HISTORY`: "The Time line is a timeline without end; without history it would show other apps' sessions only from 30 days before access was allowed."

The manifest asks for these three, so the declaration must be approved before a release with them reaches production.

## store/apple/answers.md

**App Privacy:** unchanged, "Data Not Collected".

**Notes for the reviewer**, replacing the Apple Health paragraph:

> Apple Health (in the ⋯ menu) is asked to write mindful minutes and to read them. Sessions other apps saved are shown on the Time screen (the button at the top of the home page), on this device only: they are not stored, exported, synced or sent anywhere. Sessions the app wrote are looked up to keep their notes up to date.

**Purpose strings** (in `ios/App/App/Info.plist`, already changed in this branch):

- Read: "Bell & Silence shows the mindfulness sessions other apps saved on your Time line, and finds its own to keep their notes up to date."
- Write (unchanged): "Bell & Silence writes each session you play to Apple Health as mindful minutes."

The store descriptions say nothing of Health; Apple asks that a HealthKit app's description make the use evident, so one line is wanted in `store/apple/description.txt` and `store/play/full.txt`:

> Your sessions can be saved to Apple Health [Health Connect] as mindful minutes, and mindful sessions from other apps shown beside them.

## Words in the app that are new, for Shawn's eye

- The menu item's line: "Your sessions written there, and other apps’ shown on Time".
- On another app's session: "From ‹app›, through Apple Health. Change or delete it there."
- "Showing 12 sessions from 3 other apps." and, on Android, "… 12 mindfulness sessions …".
- On a mixed group: "Delete your 2 sessions".
