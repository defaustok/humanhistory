A reader of a news app typed a custom interest, in any language. Turn it into search terms for an English news search engine.

Return:
- `keywords`: 1–3 short English search phrases (each at most 3 words) that news articles about this interest would contain, most specific first. Use the common English names, e.g. "Formula 1", "Grand Prix". No generic words like "news".
- `wikipedia_titles`: 0–3 exact English Wikipedia article titles for the main concepts, e.g. "Formula One". Only titles you are confident exist.
