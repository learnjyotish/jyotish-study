# Jyotish Study

My Jyotish class notes and study games, as a website.

- **Notes**: one page per class, with the teacher's pictures placed in the notes, a list of sections, and search across all classes.
- **Games**: Signs & lords (English and Hindi), The 27 nakṣatra (order, signs, charan, degrees, gaṇḍānt), Memory, Match the terms, and Make a category (pick terms, explain how they connect, and get it checked).

The games take their cards from the **Glossary** table at the end of each class, so every new class adds new cards without any extra work.

## What's in this folder

| Path | What it is |
|---|---|
| `index.html` | The website's front page |
| `assets/` | The look (`style.css`) and the workings (`app.js`) of the site. You don't need to touch these |
| `notes/classes.json` | The list of classes, in order |
| `notes/class-01.md` … | One file of notes per class |
| `notes/images/class-01/` … | The pictures for each class |
| `data/rashi.json` | The 12 signs and their lords in English and Hindi, for the Signs & lords game |
| `data/nakshatra.json` | The 27 nakṣatra in order with Hindi names and lords, for the Nakṣatra game (degrees, signs and charan are worked out automatically) |
| `data/decks.json` | Extra card sets for the games (signs and lords, nakṣatra and lords, and so on) |
| `.nojekyll` | An empty file that tells GitHub Pages to show the files as they are. Keep it |

## Adding a new class

1. Get the new notes as a Markdown file named like `class-06.md`, written the same way as the others. The pictures go in a folder named `class-06`, and the notes point to them like this: `![Short description](images/class-06/fig-01.jpg)`. A line in *italics* straight after a picture becomes its caption.
2. On GitHub, open the `notes` folder, click **Add file → Upload files**, and drop in `class-06.md`. Click **Commit changes**.
3. Open `notes/images`, click **Add file → Upload files**, and drop in the `class-06` picture folder. Click **Commit changes**.
4. Open `notes/classes.json`, click the pencil (Edit), and add the new file to the list, keeping the comma:

   ```json
   {
     "classes": [
       "class-01.md",
       "class-02.md",
       "class-03.md",
       "class-04.md",
       "class-05.md",
       "class-06.md"
     ]
   }
   ```

   Click **Commit changes**. The site updates within a minute or two.

For the games to pick up the new terms, keep a `## Glossary` section at the end of the class notes, with a two-column table (Term, Meaning).

## Checking categories

Each saved category has three buttons:

- **Compare with my notes** puts your reason for each term next to its glossary meaning, so you can check yourself. Free, works offline.
- **Copy for Claude.ai** copies your category plus what your notes say about each term. Paste it into a chat on claude.ai and Claude checks it. Free with your normal Claude account.
- **Check with Claude** shows Claude's verdict right on the page. It needs an API key from [platform.claude.com](https://platform.claude.com) (a separate, pay-as-you-go account; each check costs a few US cents). Paste the key under **Settings**. The key is kept in your browser only and is never saved in these files.

Your categories and ticked self-check questions are saved in the browser you use. Use **Download backup** on the category page to move them to another device.

## Previewing on your own computer (optional)

Browsers won't load the notes if you just double-click `index.html`. If you have Python installed, open a terminal in this folder and run `python3 -m http.server`, then visit http://localhost:8000. Otherwise just use the GitHub Pages link.
