import os
import re
import json
import requests
import xml.etree.ElementTree as ET
from datetime import datetime
from flask import Flask, jsonify, render_template, request

app = Flask(__name__)

FEED_URL = "https://docs.cloud.google.com/feeds/bigquery-release-notes.xml"
CACHE_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "data")
CACHE_FILE = os.path.join(CACHE_DIR, "cache.json")
CACHE_EXPIRY_SECONDS = 3600  # 1 hour cache duration

# Ensure the data directory exists for caching
if not os.path.exists(CACHE_DIR):
    os.makedirs(CACHE_DIR)

def strip_html(html_str):
    # Convert links to "text (URL)"
    text = re.sub(r'<a\s+[^>]*href=["\'](https?://[^"\']+)["\'][^>]*>(.*?)</a>', r'\2 (\1)', html_str, flags=re.IGNORECASE)
    text = re.sub(r'<a\s+[^>]*href=["\'](/[^"\']+)["\'][^>]*>(.*?)</a>', r'\2 (https://cloud.google.com\1)', text, flags=re.IGNORECASE)
    # Strip remaining tags
    text = re.sub(r'<[^>]+>', '', text)
    # Decode HTML entities
    text = text.replace('&nbsp;', ' ').replace('&amp;', '&').replace('&lt;', '<').replace('&gt;', '>').replace('&quot;', '"').replace('&#39;', "'")
    # Clean whitespace
    text = re.sub(r'\s+', ' ', text).strip()
    return text

def parse_xml_feed(xml_content):
    namespaces = {'atom': 'http://www.w3.org/2005/Atom'}
    root = ET.fromstring(xml_content)
    
    updates = []
    entry_count = 0
    
    for entry in root.findall('atom:entry', namespaces):
        entry_count += 1
        entry_title = entry.find('atom:title', namespaces)
        date_str = entry_title.text if entry_title is not None else "Unknown Date"
        
        entry_link = entry.find('atom:link[@rel="alternate"]', namespaces)
        if entry_link is None:
            entry_link = entry.find('atom:link', namespaces)
            
        link = entry_link.attrib.get('href', '') if entry_link is not None else ''
        
        content_elem = entry.find('atom:content', namespaces)
        if content_elem is None or not content_elem.text:
            continue
            
        content_html = content_elem.text
        
        # Split update details by <h3> tags
        matches = re.finditer(r'<h3[^>]*>(.*?)</h3>(.*?)(?=<h3[^>]*>|$)', content_html, re.DOTALL | re.IGNORECASE)
        match_list = list(matches)
        
        if not match_list:
            body_clean = content_html.strip()
            tweet_text = strip_html(body_clean)
            updates.append({
                'id': f"update_{entry_count}_0",
                'date': date_str,
                'type': 'Update',
                'html': body_clean,
                'text': tweet_text,
                'link': link
            })
        else:
            for idx, match in enumerate(match_list):
                update_type = match.group(1).strip()
                update_body = match.group(2).strip()
                tweet_text = strip_html(update_body)
                
                updates.append({
                    'id': f"update_{entry_count}_{idx}",
                    'date': date_str,
                    'type': update_type,
                    'html': update_body,
                    'text': tweet_text,
                    'link': link
                })
                
    return updates

def load_cache():
    if not os.path.exists(CACHE_FILE):
        return None
    try:
        with open(CACHE_FILE, 'r', encoding='utf-8') as f:
            data = json.load(f)
            # Verify required structure
            if "timestamp" in data and "updates" in data:
                return data
    except Exception:
        pass
    return None

def save_cache(updates):
    try:
        data = {
            "timestamp": datetime.utcnow().isoformat(),
            "updates": updates
        }
        with open(CACHE_FILE, 'w', encoding='utf-8') as f:
            json.dump(data, f, indent=2, ensure_ascii=False)
        return True
    except Exception:
        return False

@app.route('/')
def index():
    return render_template('index.html')

@app.route('/api/releases')
def get_releases():
    force_refresh = request.args.get('refresh', 'false').lower() == 'true'
    cache_data = load_cache()
    
    # Check if cache is still valid
    is_cache_valid = False
    if cache_data:
        try:
            cache_time = datetime.fromisoformat(cache_data["timestamp"])
            age = (datetime.utcnow() - cache_time).total_seconds()
            if age < CACHE_EXPIRY_SECONDS:
                is_cache_valid = True
        except Exception:
            pass

    # Fetch live data if requested or cache is invalid/missing
    if force_refresh or not is_cache_valid or not cache_data:
        try:
            response = requests.get(FEED_URL, timeout=12)
            response.raise_for_status()
            
            updates = parse_xml_feed(response.content)
            save_cache(updates)
            
            return jsonify({
                "status": "success",
                "source": "live",
                "timestamp": datetime.utcnow().isoformat(),
                "updates": updates
            })
            
        except Exception as e:
            # If live fetch fails, fallback to cache if available
            if cache_data:
                return jsonify({
                    "status": "success",
                    "source": "cache",
                    "timestamp": cache_data["timestamp"],
                    "updates": cache_data["updates"],
                    "warning": f"Could not fetch live updates: {str(e)}. Showing cached data."
                })
            else:
                return jsonify({
                    "status": "error",
                    "message": f"Failed to fetch updates and no cache available: {str(e)}"
                }), 500
    
    # Serve from valid cache
    return jsonify({
        "status": "success",
        "source": "cache",
        "timestamp": cache_data["timestamp"],
        "updates": cache_data["updates"]
    })

if __name__ == '__main__':
    app.run(host='127.0.0.1', port=5000, debug=True)
