"""Draw the relationship density of one simulated town.

    node scripts/simulate-social.js --seed 2 --dump town.json
    python scripts/plot-relationships.py town.json relationships.png

Needs matplotlib. Three panels:
  1. The town map: everyone at home, a line for every friendship, couple and rivalry.
  2. Friendship density between clusters (town proper, each hamlet, each farm): the share of
     pairs of people in the two clusters who are friends.
  3. Everyone's mutual opinion (mean of both scores), people grouped by cluster and house.
"""
import json
import sys
from collections import defaultdict

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.colors import LinearSegmentedColormap, ListedColormap
from matplotlib.lines import Line2D
import numpy as np

src, out = sys.argv[1], sys.argv[2]
d = json.load(open(src))

# Palette (reference dataviz palette, light mode).
TEXT, TEXT2, SURFACE = "#191919", "#666666", "#ffffff"
FRIEND, COUPLE, RIVAL = "#257de0", "#ee7fac", "#ec4647"
FAMILY = "#9c9c9c"
TILE = {".": "#f3f5ef", "t": "#e3eadb", "=": "#e2d6c0", "f": "#efe4bd", "#": "#8a8a8a", "o": "#cfcfcf"}

people = d["people"]
byid = {p["id"]: p for p in people}
homes = d["homes"]

# Order clusters: the town proper first, then hamlets, then farms.
def corder(c):
    return (0 if c == "town" else 2 if c.startswith("farm") else 1, c)
clusters = sorted({p["cluster"] for p in people}, key=corder)

# Each person's spot: inside their house, spread out so they don't sit on top of each other.
rng = np.random.default_rng(1)
pos = {}
by_home = defaultdict(list)
for p in people:
    by_home[p["home"]].append(p)
for hi, folk in by_home.items():
    h = homes[hi]
    cx, cy = (h["left"] + h["right"]) / 2, (h["top"] + h["bottom"]) / 2
    for k, p in enumerate(folk):
        a = 2 * np.pi * k / max(1, len(folk))
        r = 0 if len(folk) == 1 else min(1.6, (h["right"] - h["left"]) / 2)
        pos[p["id"]] = (cx + r * np.cos(a), cy + r * np.sin(a))

fig = plt.figure(figsize=(18, 13.5), dpi=110, facecolor=SURFACE)
gs = fig.add_gridspec(2, 2, height_ratios=[1.05, 1], width_ratios=[1, 1.15], hspace=0.18, wspace=0.12)
plt.rcParams.update({"font.size": 10, "text.color": TEXT, "axes.labelcolor": TEXT2, "xtick.color": TEXT2, "ytick.color": TEXT2})

n_friend = sum("platonic" in q["flairs"] for q in d["pairs"])
n_couple = sum("romantic" in q["flairs"] for q in d["pairs"])
n_rival = sum("rivalry" in q["flairs"] for q in d["pairs"])
fig.suptitle(f"Relationships after one simulated year (day {d['day']}): {len(people)} people, "
             f"{n_friend} friendships, {n_couple} couples, {n_rival} rivalries",
             x=0.06, ha="left", fontsize=15, fontweight="bold", color=TEXT, y=0.975)

# 1. The map.
ax = fig.add_subplot(gs[0, :])
W, H = d["width"], d["height"]
keys = list(TILE)
grid = np.array([[keys.index(ch) if ch in TILE else keys.index("o") for ch in row] for row in d["rows"]])
ax.imshow(grid, cmap=ListedColormap([TILE[k] for k in keys]), vmin=0, vmax=len(keys) - 1, interpolation="nearest",
          extent=(-0.5, W - 0.5, H - 0.5, -0.5))
def edges(flair, color, lw, style, z, alpha=0.9):
    for q in d["pairs"]:
        if flair in q["flairs"] and q["a"] in pos and q["b"] in pos:
            (x1, y1), (x2, y2) = pos[q["a"]], pos[q["b"]]
            ax.plot([x1, x2], [y1, y2], color=color, lw=lw, ls=style, zorder=z, alpha=alpha, solid_capstyle="round")
edges("familial", FAMILY, 0.8, ":", 2, 0.8)
edges("platonic", FRIEND, 1.0, "-", 3, 0.55)
edges("rivalry", RIVAL, 1.6, "--", 4)
edges("romantic", COUPLE, 2.6, "-", 5)
for p in people:
    x, y = pos[p["id"]]
    ax.scatter([x], [y], s=34 if p["age"] >= 16 else 18, color="#191919" if p["sex"] == "m" else "#666666",
               edgecolor=SURFACE, linewidth=1.2, zorder=6)
for c in d["clusters"]:
    if c["name"] == "town":
        k = c["core"]
        ax.text((k["left"] + k["right"]) / 2, k["top"] - 1.5, "Town", ha="center", va="bottom", fontsize=12, fontweight="bold", color=TEXT, zorder=7)
    else:
        ax.text(c["center"][0], c["center"][1] - 9, c["name"].title(), ha="center", va="bottom", fontsize=11, color=TEXT, zorder=7,
                bbox=dict(boxstyle="round,pad=0.2", fc=SURFACE, ec="none", alpha=0.85))
ax.set_xlim(-0.5, W - 0.5); ax.set_ylim(H - 0.5, -0.5)
ax.set_xticks([]); ax.set_yticks([])
for s in ax.spines.values():
    s.set_visible(False)
ax.set_title("Who knows whom: every person at home (dark = man, grey = woman, small = child)", loc="left", fontsize=12, color=TEXT2)
ax.legend(handles=[Line2D([], [], color=FRIEND, lw=2, label=f"friends ({n_friend})"),
                   Line2D([], [], color=COUPLE, lw=3, label=f"couple ({n_couple})"),
                   Line2D([], [], color=RIVAL, lw=2, ls="--", label=f"rivals ({n_rival})"),
                   Line2D([], [], color=FAMILY, lw=1.2, ls=":", label="family")],
          loc="upper left", bbox_to_anchor=(0, -0.01), ncol=4, frameon=False, fontsize=11)

# 2. Friendship density between clusters.
ax2 = fig.add_subplot(gs[1, 0])
idx = {c: i for i, c in enumerate(clusters)}
count = defaultdict(int)
for p in people:
    count[p["cluster"]] += 1
fr = np.zeros((len(clusters), len(clusters)))
for q in d["pairs"]:
    if "platonic" in q["flairs"]:
        i, j = idx[byid[q["a"]]["cluster"]], idx[byid[q["b"]]["cluster"]]
        fr[i, j] += 1
        if i != j:
            fr[j, i] += 1
dens = np.zeros_like(fr)
for i, a in enumerate(clusters):
    for j, b in enumerate(clusters):
        pairs = count[a] * (count[a] - 1) / 2 if i == j else count[a] * count[b]
        dens[i, j] = fr[i, j] / pairs if pairs else 0
blues = LinearSegmentedColormap.from_list("blues", ["#f4f8fd", "#cce3fd", "#84b9f3", "#338ced", "#1b64be", "#0e3d7e"])
im = ax2.imshow(dens * 100, cmap=blues, vmin=0, vmax=max(5, dens.max() * 100))
labels = [f"{c.title()} ({count[c]})" for c in clusters]
ax2.set_xticks(range(len(clusters)), labels, rotation=35, ha="right")
ax2.set_yticks(range(len(clusters)), labels)
for i in range(len(clusters)):
    for j in range(len(clusters)):
        v = dens[i, j] * 100
        ax2.text(j, i, f"{v:.0f}%" if v >= 0.5 else "0", ha="center", va="center", fontsize=10,
                 color=SURFACE if v > dens.max() * 60 else TEXT)
for s in ax2.spines.values():
    s.set_visible(False)
ax2.set_title("Friendship density: share of pairs who are friends\n(diagonal = within a cluster, people in brackets)", loc="left", fontsize=12, color=TEXT2)

# 3. Mutual opinion matrix, grouped by cluster and house.
ax3 = fig.add_subplot(gs[1, 1])
order = sorted(people, key=lambda p: (corder(p["cluster"]), p["home"], -p["age"]))
oi = {p["id"]: i for i, p in enumerate(order)}
M = np.full((len(order), len(order)), np.nan)
for q in d["pairs"]:
    i, j = oi[q["a"]], oi[q["b"]]
    M[i, j] = M[j, i] = q["score"]
M = np.nan_to_num(M, nan=0.0)
np.fill_diagonal(M, np.nan)
div = LinearSegmentedColormap.from_list("div", ["#c23233", "#ec4647", "#f5a3a3", "#efefef", "#9dc8f7", "#338ced", "#0f4a96"])
div.set_bad(SURFACE)
im3 = ax3.imshow(M, cmap=div, vmin=-100, vmax=100, interpolation="nearest")
edges_at, ticks, tlabels = [], [], []
start = 0
for c in clusters:
    n = sum(1 for p in order if p["cluster"] == c)
    ticks.append(start + n / 2 - 0.5); tlabels.append(c.title())
    start += n
    edges_at.append(start - 0.5)
for e in edges_at[:-1]:
    ax3.axhline(e, color=TEXT, lw=1.2); ax3.axvline(e, color=TEXT, lw=1.2)
ax3.set_xticks(ticks, tlabels, rotation=35, ha="right"); ax3.set_yticks(ticks, tlabels)
for s in ax3.spines.values():
    s.set_visible(False)
cb = fig.colorbar(im3, ax=ax3, fraction=0.035, pad=0.02)
cb.set_label("mutual opinion (mean of both scores)")
cb.outline.set_visible(False)
ax3.set_title("Mutual opinion of every pair, grouped by cluster and house\n(blue = like, red = dislike, grey = neutral or never met)", loc="left", fontsize=12, color=TEXT2)

fig.text(0.06, 0.012, "Simulated with scripts/simulate-social.js (one in-game year, proximity meetings within 10 squares once a day, 2%/day drift toward 0).",
         fontsize=9, color=TEXT2)
fig.savefig(out, facecolor=SURFACE, bbox_inches="tight")
print("wrote", out)
