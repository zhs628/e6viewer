"""Infer missing themes from evidence in this export only."""
from collections import Counter, defaultdict


def unique_winner(counts, minimum, share):
    if counts:
        theme, count = counts.most_common(1)[0]
        if count >= minimum and count >= sum(counts.values()) * share:
            return theme


def extend_index(computed, active, edges, direct, paragraphs):
    # Broad tags may have no index entry of their own. Their explicitly
    # categorized subtypes supply independent evidence about their meaning.
    children = defaultdict(Counter)
    endings = defaultdict(Counter)
    for tag, themes in direct.items():
        if tag not in active or len(themes) != 1:
            continue
        theme, = themes
        for parent in edges.get(tag, ()):
            children[parent][theme] += 1
        words = tag.split("_")
        for offset in range(1, len(words)):
            endings["_".join(words[offset:])][theme] += 1
    seeds = {t: next(iter(g)) for t, g in computed.items() if len(g) == 1}
    for tag in sorted(active - computed.keys()):
        winner = unique_winner(children[tag], 3, .85)
        if winner:
            seeds[tag] = winner
            computed[tag] = [winner]
    for tag in sorted(active - computed.keys()):
        parents = Counter(seeds[p] for p in edges.get(tag, ()) if p in seeds)
        winner = unique_winner(parents, 2 if tag in paragraphs else 1, 1)
        words = tag.split("_")
        for i in range(1, len(words)):
            ending = "_".join(words[i:])
            suffix = seeds.get(ending) or unique_winner(endings[ending], 4, .9)
            if suffix and (not parents or suffix in parents):
                winner = suffix
                break
        if winner:
            computed[tag] = [winner]


def refine_compounds(computed, active, direct):
    """Resolve semantic heads after simple tags have their own assignments."""
    seeds = {tag: themes[0] for tag, themes in computed.items() if len(themes) == 1}
    relational = {"on", "in", "from", "at", "to", "with", "of", "under", "behind"}
    predicates = {"action", "expression", "narrative", "body_state"}
    for tag in sorted(active):
        words = tag.split("_")
        if len(words) < 2 or len(direct.get(tag, ())) == 1:
            continue
        prefix = seeds.get(words[0])
        suffix = seeds.get(words[-1])
        winner = None
        for offset, word in enumerate(words[1:], 1):
            if word in relational:
                focus = seeds.get("_".join(words[:offset]))
                if focus in predicates:
                    winner = focus
                    break
        if not winner:
            if words[0] in relational and seeds.get("_".join(words[1:])) == "setting":
                winner = "setting"
            elif words[0].endswith("ing") and prefix in predicates:
                winner = prefix
            elif suffix == "subject" and prefix in {"clothing", "expression", "body_state"}:
                winner = prefix
            elif suffix == "action" and prefix in {"appearance", "setting", "clothing"}:
                winner = suffix
        if winner:
            computed[tag] = [winner]
