# Dockmail

The mail view of [Dockpost](https://github.com/dockpost/dockpost), the open-source,
add-on based mail client:

- folders: create, rename, move and delete them from their menu; reorder, hide and pick icons
  under "Edit"; rules for incoming mail that the server runs
- a message list with conversations and a reading pane
- "All inboxes" above the folders once there are two accounts: one list, where every action goes to
  the message's own account
- archiving, deleting, moving and snoozing (B) one message or several, picked at their picture,
  with Ctrl or with Shift, or straight from the row the mouse is on, all with undo
- writing with a signature, suggested addresses and attachments, also dropped on the message;
  replying to one or all with the original quoted, forwarding, drafts, undoing a sent message
  or sending it later
- choosing the address a message goes out from; an answer takes the one it was written to
- plain-text messages, for those who want no formatting
- text templates: keep what you wrote, and put it into another message
- a message in a window of its own, its source with all headers, and saving it as a file
- answering invitations to meetings, seeing what guests answered to your own, and a way to that day
  in the calendar
- unsubscribing from mailing lists, printing
- turning an email into an event, task or contact through other views' actions, and writing to
  someone another view names

Everything a message offers beyond its toolbar is under "More" (M), and every action has a key,
shown there and in Dockpost's command search. Without a mouse, `F6` goes on to the folders, the
list and the message, and the keys act on the message that shows the frame.

It fills Dockpost's `mail.view` slot as add-on `dockpost.mail-classic`, and talks to
Dockpost only through the public [SDK](https://www.npmjs.com/package/@dockpost/sdk) and
[components](https://www.npmjs.com/package/@dockpost/components). It moved here from the
Dockpost repository with its history.

## Install

Dockpost offers it in its first-run setup, and under Add-ons → Available add-ons.

## Development

```sh
npm ci
npm run check && npm test && npm run build   # what CI runs; the add-on lands in dist/
```

To try a change, run a development build of Dockpost with this add-on's `dist/` (see the
Development section of Dockpost's README). A released Dockpost installs a `dockpost.*` add-on
only when it is signed with the project key, so a package built here does not install there.

## Releasing

1. Set `version` in `addon.toml` and `package.json` and commit it.
2. Tag the commit `v` plus that version and push the tag.
3. `.github/workflows/release.yml` builds the add-on, signs it with Dockpost's project
   key (the Actions secret `ADDON_SIGNING_KEY`) and publishes it as a release. Its
   summary shows the version's entry: add it under `dockpost.mail-classic` in Dockpost's
   `registry/v2/index.json` in a pull request.

## Licence

[MPL-2.0](LICENSE).
