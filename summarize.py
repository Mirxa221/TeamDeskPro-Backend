import sys
import json
from transformers import pipeline

summarizer = pipeline("summarization", model="lidiya/bart-large-xsum-samsum")

text = sys.stdin.read()

result = summarizer(text, max_length=130, min_length=30, do_sample=False)

print(json.dumps({"summary": result[0]['summary_text']}))