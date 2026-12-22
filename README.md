# rexjhzhu.github.io

My website, live at https://rexjhzhu.github.io. GitHub rebuilds it about a minute after every change.

## Edit it in the browser

Go to https://rexjhzhu.github.io/edit/ and sign in with a GitHub access token. That page explains how to get one.

## Edit it by hand

Open a file on GitHub, click the pencil, change it and click **Commit changes**.

| To change | Edit |
| --- | --- |
| Home and About text | `index.md`, `about/index.md` |
| A project | its file in `_projects/` |
| The circles on the project map | `_data/areas.yml` |
| Which circles a project is in | the `type` line of its file, such as `type: [hardware, software]` |
| A blog post | its file in `_posts/`, named like `2026-12-21-my-post.md` |
| Email, links, footer, search description, visitor statistics | `_config.yml` |
| Colors, font, spacing | the top of `assets/style.css` |
| The resume (every Resume link opens this PDF) | replace `assets/files/rex-zhu-resume.pdf`, keeping the name |

To add a project, copy an existing file in `_projects/`, rename it and change the text. The file name becomes its address.

This repository is public, so anything committed here can be read by anyone, including old versions.
