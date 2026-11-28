# Kirana AI — Multilingual Voice Order Dataset V1

## Purpose
A synthetic, labeled **text** dataset for Kirana retail orders in English (en), Telugu (te), Hindi (hi), Kannada (kn), and code-switched speech (mixed). It is designed for transcript-to-product and quantity extraction, product matching, and regression testing of the uploaded Kirana AI V1 source. It is not recorded audio, a pretrained model, an official product database, or a claim that all items are present in your store.

## Files
- `products.json`, `products.csv`: catalog of product concepts, aliases, units and sample seed mappings. LEX IDs are dataset identifiers, not your store SKUs.
- `vocabulary_en.csv`, `vocabulary_te.csv`, `vocabulary_hi.csv`, `vocabulary_kn.csv`: one alias per row for each language.
- `romanized_aliases.csv`: selected Latin-script spellings and pronunciation-style transliterations, not a comprehensive phonetic dictionary.
- `quantity_phrases.csv`, `number_words.csv`: spoken quantity expressions with integer normalized quantities. Includes quarter, half, three-quarter, and regional fractional terms.
- `brand_aliases.csv`: selected brand spellings for catalog lookup; not brand SKU records.
- `ambiguous_aliases.json`: candidate concepts for generic terms, to be resolved against the active inventory.
- `train.jsonl`, `validation.jsonl`, `test.jsonl`: labeled utterances. Different sentence templates were assigned to the splits, and identical normalized utterances were removed across all splits. Products and quantity combinations recur across splits; this is **not** an independent natural-speech benchmark. Most examples are templated. Test additionally contains manually authored multi-product examples and a small challenge set of ambiguity, budget, correction, removal, availability, brand and payment requests. Those control intents are not sufficiently represented for supervised training by themselves; expand them with real examples before fitting an intent classifier.
- `orders_en.jsonl`, `orders_te.jsonl`, `orders_hi.jsonl`, `orders_kn.jsonl`, `orders_mixed.jsonl`: convenience copies by language (all splits combined; do not train on these and test on test.jsonl).
- `utterances.csv`: combined tabular copy with split labels and JSON label columns.
- `store_sku_mapping_template.csv`: bind each LEX concept to verified active SKUs in your actual inventory. For multiple variants of a concept, keep explicit variant-specific mappings; do not assign a generic alias blindly.
- `v1_seed_alias_suggestions.json`: suggested alias additions for all 20 built-in demo seed SKUs from `store-model.js`, with expected names/units. These suggestions are not an import CSV and do not alter the database. Confirm current SKU, name, unit, pack size and alias collisions first. If multiple SKUs are active for one generic name, keep a clarification step.
- `v1_parser_regression_cases.json`, `test_existing_parser.cjs`, `v1_parser_test_results.json`: regression cases and read-only Node.js harness for the original app's `panels/order-parser.js`. Test results were produced from code in the supplied ZIP (no live SQLite data accessed).
- `dataset_stats.json`: generated counts.

## Label structure
Each JSONL row has `id`, `language`, `utterance`, `intent`, `example_type`, `source`, and `items`. For a resolved add-items order, each item contains `product_id`, `quantity_base`, `base_unit`, `product_mention` and `quantity_mention`. The product ID is a concept identifier until bound to an actual SKU. For orders involving generic bath soap, tea, branded biscuits, etc., the labeled dataset concept is not proof that the exact real-world pack size is known. Ask the customer to clarify when necessary.

Kirana AI uses integer base quantities: kg -> grams; L -> millilitres; pcs -> whole units. For example, పావు కిలో is 250 grams, అర కిలో is 500 grams, and రెండు సబ్బులు is 2 pieces. A packaged 100g soap purchased twice is 2 pieces, NOT 200 pieces or 200g of loose inventory. `budget` labels carry `budget_paise`, not a fabricated weight; calculate using the current product's verified price and the app's rounding rules. A request such as “two shampoos” does not specify bottles vs sachets. `clarify_*` and `resolve_catalog_variant` records intentionally have empty `items`. “పావు పావు” or the transcript “కాల్ కిలో” may be ambiguous; confirm rather than double or silently convert. Regional terms and brand spellings are suggestions and need native-speaker review.

## Integration with your V1 project
1. Back up the original project and store database. Extract this dataset alongside it, or into a new `training-data/` directory. Do not overwrite original files.
2. Export the actual product catalog from Inventory > Export CSV. Use the mapping template to map concepts/aliases to real active SKU(s), sale units, pack sizes and brands. Never use invented SKU mappings or overwrite price and stock fields. The provided source has 20 sample products; the expanded catalog is a proposed vocabulary, not the actual store catalog.
3. For the original rule-based parser, add verified aliases using the Inventory product editor (or an independently reviewed migration). The app supports up to 100 aliases per product. Do not directly import the vocabulary CSV as a catalog CSV: the importer requires valid product SKU, category, sale unit, purchase price, selling price and other fields, and rejects existing SKUs. No invented prices or inventory balances are provided.
4. Run regression tests using Node.js 18+ (Node.js 22 used here):
   ```sh
   node training-data/test_existing_parser.cjs /path/to/Kirana_AI_V1_Source
   ```
   If the dataset folder is beside the source folder, use the correct relative path. This script reads the source and runs the parser against seeded products in memory; no database edits or sales are made. It reports both baseline and in-memory alias additions. Fix failed number-word, joined fraction, filler, separator and unit cases in the parser rather than treating aliases as a complete solution. The supplied regression results are text parsing results only.
5. For speech-to-text, use a multilingual ASR system and pass supported language locales (te-IN, hi-IN, kn-IN, en-IN) and catalog vocabulary/hotwords where supported. To fine-tune ASR you need consented audio + matching transcripts, different speakers, local accents, actual shop noise, microphone variation and a speaker-disjoint held-out test set. This ZIP has no audio and does not improve speech recognition automatically.
6. Use train.jsonl to train a transcript-to-intent/entity model or build normalization rules. Validate on validation.jsonl, then run test.jsonl. Add real-world controls and difficult utterances. Check exact full-order match, product precision/recall, quantity accuracy, unit accuracy, ambiguity handling and ASR word error rate on real recordings. Template metrics do not predict live store accuracy.
7. In the billing flow, normalize, resolve against active SKUs, verify pack/brand/units, show recognized order for review, clarify unresolved phrases and confirm before charging or modifying stock. Never let a model silently invent a product or price. Retain the original server-side billing, stock, authentication and validation logic.

## Dataset limitations
Synthetic examples were authored and template-generated for this request, not taken from a private or proprietary pretraining corpus. The corpus includes formulaic sentences, script variations and selected transliterations, but is not exhaustive and has not been independently reviewed by native speakers or trained/evaluated on audio. Some aliases may be region-specific or overlap with variants. Brands are examples, not an assurance of available sizes. The original app was not changed. No real customer records, database, prices, or credentials are included. Test outputs indicate gaps, not production readiness. Review and expand with consented, representative shop data before using for live sales.

`alias_collision_review.csv` lists exact normalized aliases assigned to more than one concept within this dataset; a store-specific collision review is still required.
