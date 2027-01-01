# Asking Apple for the device's real name

A draft, not sent. The owner sends it: https://developer.apple.com/contact/request/user-assigned-device-name/

Without the entitlement `com.apple.developer.device-information.user-assigned-device-name` an iPhone calls itself "iPhone", so two iPhones in a list
look the same.

**What the app does with the name.** Bell & Silence is a meditation timer. A person's own devices keep their practices and history in step directly, over the
local network, with no account and no server. To join two devices, a person opens Sync and presses +. The devices nearby are listed by name, and the
person picks theirs; each device then shows the same number and the other's name, and asks Yes or No.

**Why the generic name is not enough.** With two iPhones in one home, both are listed as "iPhone". The person cannot tell which is theirs, and joining the wrong
one merges two people's histories, which cannot be undone. The name is what makes the question answerable.

**Who sees it.** The name is shown only in the app's screens for joining and syncing. It goes to other devices on the same local network only while + is open, and
to devices already joined. It is not sent to us or anyone else, and is not used for tracking or to identify a person. It can be changed in the app.

**Pictures:** `1-add.png` (the list), `2-question.png` and `3-question-other.png` (the two devices ask). The names in them are made up.
