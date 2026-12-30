# Connect Traktov to your game

**[Versión en español](CONECTAR.md)** · [Back to the Traktov page](README.md#english)

[![Video: how to connect Traktov to your game, step by step](imagenes/video-connect.jpg)](https://youtu.be/8OD4MBUUPZY)

There is no account to link and no password to type. Traktov knows your progress and your position because it reads two folders the game leaves on your disk:

| Folder | What it is for |
|---|---|
| **Logs** | Marks the quests you accept, complete or fail, and opens the map of your raid |
| **Screenshots** | Shows where you are every time you take a screenshot in raid |

It almost always finds them by itself, even on another drive. If it doesn't, choose them yourself:

![Walkthrough: open Sync, choose the game folder, choose the Screenshots folder and see your position on the map](imagenes/connect-folders.webp)

## 1. Check if it is already connected

Open the **Sync** tab and find **Game folders**.

![Game folders: 1, the status; 2, the Logs folder; 3, the screenshots folder](imagenes/game-folders.jpg)

The status (1) should show these two lines with a green check mark ✔:

- **✔ Logs: Reading…**
- **✔ Screenshots: Watching…**

The ⚠ sign shows which folder is missing.

If you see both, go to [step 4](#4-test-it).

## 2. Choose the Logs folder

Press **Browse…** next to *Tarkov Logs folder* (2) and choose the folder where you installed the game. Traktov looks inside for the one named **`Logs`** and tells you which one it found. You can also choose it directly:

| How you installed the game | Where it is |
|---|---|
| Battlestate launcher | `<game folder>\Logs`, next to `EscapeFromTarkov.exe` |
| Steam | `<Steam library>\steamapps\common\Escape from Tarkov\build\Logs` |

**Don't remember where you installed it?**
- On Steam: right-click the game → **Manage** → **Browse local files**. Open `build` and `Logs` is there.
- With the launcher: search for `EscapeFromTarkov.exe` in File Explorer, right-click it → **Open file location**. `Logs` is in that same folder.

This step needs v143 or newer. In v142 or older you have to choose the `Logs` folder itself; update with the button that appears at the top.

## 3. Choose the screenshots folder

Press **Browse…** next to *Screenshots folder* (3) and choose your **Documents** folder, or **`Screenshots`** directly. The game keeps it there:

`Documents\Escape From Tarkov\Screenshots`

**Did you move your Documents to another drive or to OneDrive?** Press <kbd>Windows</kbd> + <kbd>R</kbd>, type `shell:Personal` and confirm. Your Documents folder opens, wherever it is. Inside, look for `Escape From Tarkov` and then `Screenshots`.

**The folder doesn't exist?** Take a screenshot inside the game and it will be created.

## 4. Test it

1. Get into a raid.
2. Take a screenshot with the in-game key. The game comes with <kbd>Print Screen</kbd>, but any key you set works, such as <kbd>F12</kbd>. You can see it and change it in the game settings, under **Controls**, as **Screenshot**.
3. Look at the **Map** tab in Traktov: your position should appear.

Only screenshots taken by the game itself work, because it writes your position in the file name. The ones from Windows (<kbd>Windows</kbd> + <kbd>Shift</kbd> + <kbd>S</kbd>), Steam or your graphics card don't have it. Steam also uses <kbd>F12</kbd>: if you didn't set that key in the game controls, you only get the Steam screenshot.

## 5. Mark the quests you already had

Traktov marks what it finds in the logs saved on your PC. If you reinstalled the game or deleted logs, older quests will be missing. To catch up:

1. In Traktov, open **My PMC** and find **Detect your active quests from a screenshot**.
2. In the game, outside a raid, open **Character → Tasks** and take a screenshot with the same in-game key. Traktov reads it by itself and shows you the list. If you have many quests, scroll down and take another one.
3. Check what was detected and press **Apply**. Quests that come before your active ones are marked as completed.

Optional: you can also paste an image there with <kbd>Ctrl</kbd> + <kbd>V</kbd>, drop it or choose it. Any screenshot works for this step, even one from Windows.

![Detect your active quests from a screenshot](imagenes/detect-quests.jpg)

## If something doesn't work

| What you see | What to do |
|---|---|
| **I couldn't find Tarkov's Logs folder** | Choose it yourself: [step 2](#2-choose-the-logs-folder) |
| **There are no Tarkov logs here** | It is the wrong folder. Choose the game folder or the one named `Logs` |
| **There are no logs … yet** | The folder is right. Open the game once |
| **Watching…, but there are no game screenshots there** | It is another folder, such as the one Windows uses for its own screenshots. Choose the one in Documents: [step 3](#3-choose-the-screenshots-folder) |
| **Those screenshots are not from the game** | You chose the folder Windows uses. Those don't carry your position: take one in raid with the in-game screenshot key |
| **No screenshots yet** | The folder is right. Take one in raid with the in-game screenshot key |
| **The folder … Screenshots doesn't exist** | Take a screenshot in the game. If nothing changes, choose it yourself: [step 3](#3-choose-the-screenshots-folder) |
| **Watching…**, but your position doesn't appear | Check that the screenshot is new and was taken in raid with the in-game key |
| You moved the game and it still reads the old folder | Choose the new one with **Browse…** |
| You want automatic detection back | Clear the box and press **Save** |
| The quests belong to another mode | At the top right choose **PvP**, **PvP Season** or **PvE**: each one keeps its own progress |

Still not connecting? Write to us with the **Feedback** button in the app and copy the status lines (1). The message is public: if the path shows your Windows user name, remove it first.
