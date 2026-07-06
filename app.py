import os
import time
import urllib.request
import xml.etree.ElementTree as ET
from flask import Flask, jsonify, render_template, request
from bs4 import BeautifulSoup

app = Flask(__name__)

# Feed URL
FEED_URL = "https://docs.cloud.google.com/feeds/bigquery-release-notes.xml"

# In-memory cache for release notes
cache = {
    "data": None,
    "last_fetched": 0,
    "expiry": 3600  # 1 hour cache duration
}

def parse_release_notes(xml_data):
    """
    Parses the Atom XML feed data and extracts individual release note items.
    """
    root = ET.fromstring(xml_data)
    
    # Get feed namespace
    ns = ""
    if root.tag.startswith("{"):
        ns = root.tag.split("}")[0] + "}"
        
    entries = root.findall(f"{ns}entry")
    parsed_items = []
    
    for idx, entry in enumerate(entries):
        title = entry.find(f"{ns}title").text  # e.g., "July 01, 2026"
        updated = entry.find(f"{ns}updated").text  # e.g., "2026-07-01T00:00:00-07:00"
        entry_id = entry.find(f"{ns}id").text
        content_el = entry.find(f"{ns}content")
        
        if content_el is None or not content_el.text:
            continue
            
        soup = BeautifulSoup(content_el.text, 'html.parser')
        
        current_category = "Update"
        current_elements = []
        item_counter = 0
        
        # Iterate through elements to group them under headings
        for child in soup.contents:
            if child.name in ['h3', 'h4']:
                # Save the previous item before starting a new category
                if current_elements:
                    desc_html = "".join(str(el) for el in current_elements)
                    # Get clean text snippet for tweeting
                    desc_text = BeautifulSoup(desc_html, 'html.parser').get_text(separator=' ', strip=True)
                    parsed_items.append({
                        "id": f"{entry_id}_item_{item_counter}",
                        "date": title,
                        "updated_all": updated,
                        "category": current_category,
                        "content_html": desc_html,
                        "content_text": desc_text
                    })
                    item_counter += 1
                
                current_category = child.get_text(strip=True)
                current_elements = []
            else:
                if str(child).strip():
                    current_elements.append(child)
                    
        # Append the final item
        if current_elements:
            desc_html = "".join(str(el) for el in current_elements)
            desc_text = BeautifulSoup(desc_html, 'html.parser').get_text(separator=' ', strip=True)
            parsed_items.append({
                "id": f"{entry_id}_item_{item_counter}",
                "date": title,
                "updated_all": updated,
                "category": current_category,
                "content_html": desc_html,
                "content_text": desc_text
            })
            
    return parsed_items

def fetch_feed_data():
    """
    Fetches XML feed from Google Cloud Feed URL.
    """
    req = urllib.request.Request(
        FEED_URL, 
        headers={'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AntigravityBigQueryNotes/1.0'}
    )
    with urllib.request.urlopen(req, timeout=15) as response:
        return response.read()

@app.route("/")
def index():
    return render_template("index.html")

@app.route("/api/releases")
def get_releases():
    """
    API endpoint to fetch releases. Supports 'refresh=true' query parameter.
    """
    force_refresh = request.args.get("refresh", "false").lower() == "true"
    current_time = time.time()
    
    # Check if cache is valid and refresh is not forced
    if cache["data"] is not None and not force_refresh and (current_time - cache["last_fetched"] < cache["expiry"]):
        return jsonify({
            "status": "success",
            "source": "cache",
            "last_fetched": cache["last_fetched"],
            "data": cache["data"]
        })
        
    try:
        xml_data = fetch_feed_data()
        parsed_data = parse_release_notes(xml_data)
        
        # Update cache
        cache["data"] = parsed_data
        cache["last_fetched"] = current_time
        
        return jsonify({
            "status": "success",
            "source": "network",
            "last_fetched": current_time,
            "data": parsed_data
        })
    except Exception as e:
        # If network call fails but cache is present, return stale cache with warning
        if cache["data"] is not None:
            return jsonify({
                "status": "warning",
                "message": f"Failed to fetch live feed: {str(e)}. Serving cached data.",
                "source": "cache_fallback",
                "last_fetched": cache["last_fetched"],
                "data": cache["data"]
            })
        return jsonify({
            "status": "error",
            "message": f"Failed to fetch release notes: {str(e)}"
        }), 500

if __name__ == "__main__":
    app.run(host="127.0.0.1", port=5000, debug=True)
