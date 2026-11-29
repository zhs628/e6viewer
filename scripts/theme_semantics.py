"""Build-time Wiki definition classifier. The client downloads only predictions."""
from pathlib import Path
import re

import numpy as np
from scipy.sparse import csr_matrix, hstack
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression

DESCRIPTIONS = {
    "subject": ["The number of characters in the picture, how many individuals appear together.", "Which kinds of characters are present, their gender, social role or relationship."],
    "appearance": ["An anatomical feature, part of an animal's body, including its size, shape, markings, and coloration."],
    "action": ["A physical activity, movement, gesture, posture, or interaction between characters."],
    "expression": ["The emotion shown by a facial expression, or the direction in which someone is looking."],
    "clothing": ["Clothes, accessories, costumes, wearable items, and how a character is dressed."],
    "setting": ["A location, surface, piece of furniture, tool, food, or physical object in the environment."],
    "camera": ["The perspective of the viewer, camera angle, framing or composition of the picture."],
    "narrative": ["Storytelling, narrative techniques, scene transitions, video editing, dialogue, speech, text, sounds and music."],
    "body_state": ["A physical condition of the body, bodily secretions, body fluids or physiological responses."],
}

# Describe each independent aspect of a UI section separately. These
# prototypes provide evidence for concepts with few Wiki group entries.
FACETS = {
    "subject": [
        "How many characters are present in a picture, from a single individual to a group.",
        "The sex, gender, age, relative size, identity, occupation or social role of the participants.",
        "The character's general physical form or the relationship between the participants.",
    ],
    "appearance": [
        "The shape, size, color or texture of a body part.",
        "An anatomical structure, part of the body or internal organ.",
        "Patterns, coloration and markings on skin, fur and feathers.",
    ],
    "clothing": [
        "An article of clothing, footwear or protective gear worn on the body.",
        "A piece of jewelry, a wearable accessory or an ornament.",
        "How a garment is worn, which clothing is absent and which parts of the body it exposes.",
    ],
    "action": [
        "A physical act a character performs on another character or an object.",
        "The position of the body, movement of its limbs, a gesture or an athletic activity.",
        "A change that takes place over time: a character changes shape or an object grows or moves.",
        "Sexual activity or physical stimulation, how the partners interact and position themselves.",
    ],
    "expression": [
        "An emotion, facial expression, smile, expression of anxiety or surprise.",
        "The direction of a character's gaze or whom they look at.",
    ],
    "body_state": [
        "A physiological condition, injury, physical impairment or involuntary bodily reaction.",
        "A fluid or secretion produced by the body, or where it lands afterwards.",
        "A character's body odor, smell, perspiration or scent.",
    ],
    "setting": [
        "The environment where the picture takes place, the location, weather or scenery.",
        "A physical object, item of furniture, tool, machine, substance, food or plant in the surroundings.",
    ],
    "camera": [
        "A style of art, camera angle, perspective, crop or way of rendering the image.",
        "The framing and focus of the picture, which subject attracts visual attention.",
    ],
    "narrative": [
        "Words spoken or written to communicate something, a specific phrase or line of dialogue.",
        "A sound, sound effect, written onomatopoeia or music.",
        "A symbolic visual indicator used to express a sound, thought or reaction in a comic.",
        "An editing technique, narrative device, genre of fiction or transition between scenes.",
    ],
}



def encode(texts, directory):
    import onnxruntime as ort
    from tokenizers import Tokenizer
    options = ort.SessionOptions()
    options.intra_op_num_threads = 4
    options.inter_op_num_threads = 1
    model = ort.InferenceSession(str(directory / "model.onnx"), options, providers=["CPUExecutionProvider"])
    tokenizer = Tokenizer.from_file(str(directory / "tokenizer.json"))
    tokenizer.enable_truncation(max_length=80)
    tokenizer.enable_padding()
    result = []
    for start in range(0, len(texts), 32):
        batch = tokenizer.encode_batch(texts[start:start + 32])
        feed = {k: np.array([getattr(x, attr) for x in batch], dtype=np.int64)
                for k, attr in (("input_ids", "ids"), ("attention_mask", "attention_mask"), ("token_type_ids", "type_ids"))}
        hidden = model.run(None, feed)[0]
        mask = feed["attention_mask"][:, :, None]
        vectors = (hidden * mask).sum(axis=1) / mask.sum(axis=1)
        result.append((vectors / np.maximum(np.linalg.norm(vectors, axis=1, keepdims=True), 1e-9)).astype("float32"))
    return np.concatenate(result)


def classify_definitions(computed, paragraphs, direct, directory, mobile_head=None):
    tags, texts = [], []
    for tag, paragraph in sorted(paragraphs.items()):
        if tag in computed and len(computed[tag]) != 1:
            continue
        plain = re.sub(r"\[\[([^\]|]+)(?:\|([^\]]+))?\]\]", lambda m: m[2] or m[1], paragraph)
        plain = re.sub(r"\[[^\]]*\]|https?://\S+", " ", plain).strip()
        if len(plain.split()) >= 4:
            tags.append(tag)
            texts.append(tag.replace("_", " ") + ". " + plain)
    descriptions = [(k, v) for k, values in DESCRIPTIONS.items() for v in values]
    facets = [(k, v) for k, values in FACETS.items() for v in values]
    features = encode(texts + [v for k, v in descriptions + facets], Path(directory))
    anchors = features[len(tags):len(tags) + len(descriptions)]
    facet_vectors = features[len(tags) + len(descriptions):]
    train = [i for i, t in enumerate(tags) if t in computed]
    labels = [computed[tags[i]][0] for i in train]
    words = TfidfVectorizer(ngram_range=(1, 2), min_df=2, sublinear_tf=True, max_features=45000)
    chars = TfidfVectorizer(analyzer="char_wb", ngram_range=(3, 5), min_df=3, sublinear_tf=True, max_features=45000)
    training_text = [texts[i] for i in train]
    lexical = [encoder.fit(training_text).transform(texts) for encoder in (words, chars)]
    combined = hstack([csr_matrix(features[:len(tags)]), *(matrix * .25 for matrix in lexical)], format="csr")
    weights = [1 if tags[i] in direct else .45 for i in train]
    model = LogisticRegression(C=8, max_iter=400).fit(combined[train], labels, sample_weight=weights)
    # A second classifier trained solely on Wiki group entries has never
    # been taught the tentative labels inherited from compounds and parents.
    strong = [i for i in train if tags[i] in direct and len(direct[tags[i]]) == 1]
    reviewer = LogisticRegression(C=12, max_iter=400, class_weight="balanced")
    reviewer.fit(features[strong], [computed[tags[i]][0] for i in strong])
    if mobile_head:
        import json
        payload = dict(classes=reviewer.classes_.tolist(), weights=reviewer.coef_.round(7).tolist(),
                       bias=reviewer.intercept_.round(7).tolist(),
                       anchors=[(name, vec.round(7).tolist()) for (name, _), vec in zip(descriptions, anchors)])
        mobile_head.write_text(json.dumps(payload, separators=(",", ":")))
    for start in range(0, len(tags), 1024):
        end = min(start + 1024, len(tags))
        vectors = features[start:end]
        prior = vectors @ anchors.T
        scores = model.decision_function(combined[start:end])
        for j, theme in enumerate(model.classes_):
            cols = [c for c, (k, v) in enumerate(descriptions) if k == theme]
            if cols:
                scores[:, j] += 8 * prior[:, cols].max(axis=1)
        review = reviewer.decision_function(vectors)
        for j, theme in enumerate(reviewer.classes_):
            cols = [c for c, (k, v) in enumerate(descriptions) if k == theme]
            if cols:
                review[:, j] += 8 * prior[:, cols].max(axis=1)
        matches = vectors @ facet_vectors.T
        facet_scores = np.stack([matches[:, [i for i, (name, _) in enumerate(facets) if name == theme]].max(axis=1)
                                 for theme in reviewer.classes_], axis=1)
        for row, tag in enumerate(tags[start:end]):
            prediction = str(model.classes_[scores[row].argmax()])
            proposed = str(reviewer.classes_[review[row].argmax()])
            separated = np.sort(review[row])
            margin = separated[-1] - separated[-2]
            ordered = np.argsort(facet_scores[row])
            best = ordered[-1]
            gap = facet_scores[row, best] - facet_scores[row, ordered[-2]]
            if tag not in direct and gap >= .11 and facet_scores[row, best] >= .33:
                computed[tag] = [str(reviewer.classes_[best])]
            elif tag not in direct and margin >= 2 and (proposed == prediction or tag not in computed):
                computed[tag] = [proposed]
            else:
                computed.setdefault(tag, [prediction])
