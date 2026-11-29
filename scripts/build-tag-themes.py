"""Build the e621 post tag index from matching CSV export snapshots."""

import argparse
from collections import Counter, defaultdict
import csv
import gzip
import json
from pathlib import Path
import re

# These keys are the view's section IDs, independent of the Wiki's tag names.
GROUPS = {
    "subject": "genders body_types size character_relations professions",
    "appearance": "anatomy feral_anatomy body_appearance markings piercing hair figures weight colors",
    "clothing": "clothes outfits fashion nudity",
    "expression": "facial_expressions",
    "action": "penetration_tags sex_positions magic physical_harm pose touching grab sports character_moving romance bondage bdsm",
    "setting": "settings background locations food objects weapons",
    "camera": "optics layout art_style",
    "narrative": "narrative_elements language sound_effects",
}
GROUP_THEME = {group: theme for theme, groups in GROUPS.items() for group in groups.split()}
WEAK_GROUPS = {"genders", "size", "romance", "character_moving", "nudity"}
WIKI_LINK = r"(?:\[\[([^\]|]+)(?:\|[^\]]*)?\]\]|\{\{([^\}|]+)(?:\|[^\}]*)?\}\})"
LIST_ENTRY = re.compile(r"^\s*\*+\s*(?:\[b\]|\[i\])*" + WIKI_LINK)
LINK = re.compile(WIKI_LINK)
HEADING = re.compile(r"^\s*h(\d)\.\s*(.*)", re.I)
SECTION = re.compile(r"^\s*\[section[^\]=]*(?:=([^\]]*))?\]", re.I)


def rows(path):
    with gzip.open(path, "rt", encoding="utf-8", newline="") as stream:
        yield from csv.DictReader(stream)


def normalize(value):
    return value.strip().lower().replace(" ", "_")


def build_index(wiki, aliases, implications, tags, model_dir=None, mobile_head=None):
    alias = {row["antecedent_name"]: row["consequent_name"]
             for row in rows(aliases) if row["status"] == "active"}

    def canonical(tag):
        path = {}
        while tag in alias:
            if tag in path:
                cycle_start = path[tag]
                return min(name for name, offset in path.items() if offset >= cycle_start)
            path[tag] = len(path)
            tag = alias[tag]
        return tag

    general = {row["name"] for row in rows(tags)
               if row["category"] == "0" and int(row["post_count"]) > 0}
    active = {canonical(tag) for tag in general}
    evidence = defaultdict(dict)
    definitions = {}
    paragraphs = {}
    for page in rows(wiki):
        title = normalize(page["title"])
        if not title.startswith("tag_group:"):
            if title in active:
                paragraph = next((line for line in page["body"].splitlines()
                                  if line.strip() and not re.match(r"^\s*(?:thumb\s|\[[#/]|h\d\.|\*)", line, re.I)), "")
                paragraphs[title] = paragraph
                definitions[title] = tuple(group for match in LINK.finditer(paragraph)
                                           if (group := normalize(match[1] or match[2])).startswith("tag_group:"))
            continue
        group = title.removeprefix("tag_group:")
        if group not in GROUP_THEME:
            continue
        headings, nested = [], []
        for line in page["body"].splitlines():
            if heading := HEADING.match(line):
                level = int(heading[1])
                while headings and headings[-1][0] >= level:
                    headings.pop()
                headings.append((level, heading[2].lower()))
            if section := SECTION.match(line):
                nested.append((section[1] or "").lower())
            match = LIST_ENTRY.match(line)
            if group == "sound_effects" and not match and line.lstrip().startswith("[tr][td]"):
                match = LINK.match(line.lstrip()[len("[tr][td]"):].lstrip())
            if heading and not match:
                links = [m for m in LINK.finditer(heading[2]) if not (m[1] or m[2]).startswith("#")]
                if len(links) == 1:
                    match = links[0]
            context = " ".join([heading for _, heading in headings] + nested)
            context = context.replace("_", " ")
            if match and not re.search(r"\b(see also|related tags|navigation)\b|\brelated\s*:", context):
                theme = GROUP_THEME[group]
                weight = 1 if group in WEAK_GROUPS else 2
                depth = len(line.lstrip()) - len(line.lstrip().lstrip("*"))
                if group == "professions" and depth > 1:
                    continue
                if group == "magic":
                    if "outfit" in context:
                        theme, weight = "clothing", 3
                    elif "magic casters" in context:
                        theme = "subject"
                    elif "places" in context:
                        theme = "setting"
                    elif "powers" in context:
                        theme, weight = "action", 3
                    else:
                        continue
                elif group == "clothes" and "by body location" in context:
                    weight = 4
                elif group == "clothes" and (heading or "clothed" in context):
                    weight = 4
                elif group == "body_types" and heading:
                    weight = 4
                elif group == "body_appearance" and "most important tags" in context:
                    weight = 1
                elif group == "figures" and "gender related" in context:
                    theme, weight = "subject", 3
                elif group == "bondage" and "gear" in context:
                    theme, weight = "clothing", 3
                elif group == "colors":
                    if "clothing colors" in context:
                        theme, weight = "clothing", 4
                    elif "body colors" in context and (not heading or "colors" in heading[2].lower()):
                        theme, weight = "appearance", 4
                    else:
                        continue
                elif group == "sound_effects" and "action verbs" in context and "[/td][td][[" in line:
                    theme, weight = "action", 3
                elif group == "genders" and "appearance related" in context:
                    theme = "appearance"
                elif group == "anatomy" and re.search(r"\bbody fluids\b", context):
                    theme, weight = "body_state", 3
                elif group == "physical_harm" and re.search(r"\b(injury|postmortem)\b", context):
                    theme = "body_state"
                elif group in {"sports", "bondage", "bdsm"} and re.search(r"\b(equipment|objects|materials|binders)\b", context):
                    if group == "bondage" and depth > 1 and "materials" in context:
                        theme = "action"
                    else:
                        theme, weight = "setting", 3
                elif heading and group == "penetration_tags" and "other relationships" in context:
                    theme = "subject"
                elif group == "food" and "interacting with" in context:
                    theme = "action"
                elif group in {"optics", "pose"} and re.search(r"\b(gaze|looking)\b", context):
                    theme, weight = "expression", 3
                elif group == "genders" and re.search(r"\b(sexual|penetration)\b", context):
                    theme, weight = "action", 1
                tag = canonical(normalize(match[1] or match[2]))
                evidence[tag][theme] = max(weight, evidence[tag].get(theme, 0))
            for _ in re.finditer(r"\[/section\]", line, re.I):
                if nested:
                    nested.pop()

    direct = {tag: {theme for theme, weight in scores.items() if weight == max(scores.values())}
              for tag, scores in evidence.items()}
    edges = defaultdict(set)
    for row in rows(implications):
        if row["status"] == "active":
            source = canonical(row["antecedent_name"])
            if source in active:
                edges[source].add(canonical(row["consequent_name"]))

    def classify(tag):
        listed = direct.get(tag, set())
        if len(listed) == 1:
            return listed
        targets = edges.get(tag, ())
        words = tag.split("_")
        for length in range(len(words) - 1, 0, -1):
            prefix = canonical("_".join(words[:length]))
            if prefix in targets and evidence.get(prefix, {}).get("body_state") == 3:
                if not listed or "body_state" in listed:
                    return {"body_state"}
        related = set().union(*(direct.get(target, set()) for target in targets))
        for start in range(1, len(words)):
            suffix = canonical("_".join(words[start:]))
            themes = direct.get(suffix, set())
            if listed:
                themes = themes & listed
            if len(themes) == 1 and related <= themes:
                return themes
        votes = Counter()
        for target in targets:
            themes = direct.get(target, set())
            if len(themes) == 1:
                votes.update(themes)
        ranked = votes.most_common(2)
        if ranked and ranked[0][1] >= 2 and (len(ranked) == 1 or ranked[0][1] > ranked[1][1]):
            winner = ranked[0][0]
            if not listed or winner in listed:
                return {winner}
        if listed:
            return listed
        return {GROUP_THEME[group] for link in definitions.get(tag, ())
                if (group := link.removeprefix("tag_group:")) in GROUP_THEME}

    computed = {tag: sorted(themes) for tag in sorted(active) if (themes := classify(tag))}
    from theme_inference import extend_index, refine_compounds
    extend_index(computed, active, edges, direct, paragraphs)
    if model_dir:
        from theme_semantics import classify_definitions
        classify_definitions(computed, paragraphs, direct, model_dir, mobile_head)
        # Complete unlisted compounds after the semantic pass makes their heads available.
        for tag in sorted(active - computed.keys()):
            parts = tag.split("_")
            for offset in range(1, len(parts)):
                head = "_".join(parts[offset:])
                themes = computed.get(head)
                if themes and len(themes) == 1 and head in edges.get(tag, ()):
                    computed[tag] = themes
                    break
    refine_compounds(computed, active, direct)
    names = general | {tag for tag, target in alias.items() if canonical(target) in active}
    return {tag: computed[target] for tag in sorted(names) if (target := canonical(tag)) in computed}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ("wiki", "aliases", "implications", "tags"):
        parser.add_argument("--" + name, required=True, type=Path)
    parser.add_argument("--output", type=Path, default=Path("src/post-tag-themes.json.gz"))
    parser.add_argument("--model-dir", type=Path, help="Quantized MiniLM ONNX model and tokenizer directory")
    parser.add_argument("--mobile-head", type=Path)
    args = parser.parse_args()
    index = build_index(args.wiki, args.aliases, args.implications, args.tags, args.model_dir, args.mobile_head)
    if not index:
        raise SystemExit("No tag themes could be generated")
    temporary = args.output.with_suffix(".tmp")
    encoded = (json.dumps(index, ensure_ascii=False, separators=(",", ":")) + "\n").encode("utf-8")
    temporary.write_bytes(gzip.compress(encoded, compresslevel=9, mtime=0))
    temporary.replace(args.output)
    print(f"Indexed {len(index):,} tags and aliases")


if __name__ == "__main__":
    main()
