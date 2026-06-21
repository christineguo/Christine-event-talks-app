import os
import requests
import xml.etree.ElementTree as ET
from flask import Flask, render_template, jsonify
from bs4 import BeautifulSoup

app = Flask(__name__)

FEED_URL = "https://docs.cloud.google.com/feeds/bigquery-release-notes.xml"

def fetch_and_parse_feed():
    try:
        response = requests.get(FEED_URL, timeout=10)
        if response.status_code != 200:
            raise Exception(f"Failed to fetch feed, status code {response.status_code}")
        
        xml_content = response.content
        root = ET.fromstring(xml_content)
        
        ns = {'atom': 'http://www.w3.org/2005/Atom'}
        entries = root.findall('atom:entry', ns)
        
        all_updates = []
        update_id_counter = 1
        
        for entry in entries:
            date_str = entry.find('atom:title', ns).text.strip()
            updated_str = entry.find('atom:updated', ns).text.strip()
            
            link_elem = entry.find('atom:link', ns)
            link_url = link_elem.attrib.get('href', '') if link_elem is not None else ''
            
            content_elem = entry.find('atom:content', ns)
            content_html = content_elem.text if content_elem is not None else ''
            
            if not content_html:
                continue
                
            # Parse the content HTML to separate into multiple release items if necessary
            soup = BeautifulSoup(content_html, 'html.parser')
            
            entry_updates = []
            current_category = "General"
            current_elements = []
            
            for element in soup.contents:
                if element == '\n' or element == ' ':
                    continue
                if hasattr(element, 'name') and element.name == 'h3':
                    if current_elements or current_category != "General":
                        html_str = "".join(str(el) for el in current_elements).strip()
                        # Extract clean text for search and tweet
                        text_str = BeautifulSoup(html_str, 'html.parser').get_text().strip()
                        
                        entry_updates.append({
                            'category': current_category,
                            'html': html_str,
                            'text': text_str
                        })
                        current_elements = []
                    current_category = element.get_text().strip()
                else:
                    current_elements.append(element)
                    
            if current_elements or current_category != "General":
                html_str = "".join(str(el) for el in current_elements).strip()
                text_str = BeautifulSoup(html_str, 'html.parser').get_text().strip()
                entry_updates.append({
                    'category': current_category,
                    'html': html_str,
                    'text': text_str
                })
            
            # If no sections were found (i.e. no <h3> tags), we treat the whole content as "General"
            if not entry_updates:
                clean_text = soup.get_text().strip()
                entry_updates.append({
                    'category': 'General',
                    'html': content_html,
                    'text': clean_text
                })
                
            # Add dates and links to each update sub-item
            for update in entry_updates:
                all_updates.append({
                    'id': f"upd_{update_id_counter}",
                    'date': date_str,
                    'updated': updated_str,
                    'link': link_url,
                    'category': update['category'],
                    'html': update['html'],
                    'text': update['text']
                })
                update_id_counter += 1
                
        return all_updates, None
        
    except Exception as e:
        return None, str(e)

@app.route('/')
def index():
    return render_template('index.html')

@app.route('/api/releases')
def releases_api():
    updates, error = fetch_and_parse_feed()
    if error:
        return jsonify({
            'success': False,
            'error': error,
            'updates': []
        }), 500
        
    return jsonify({
        'success': True,
        'updates': updates
    })

if __name__ == '__main__':
    # Using 127.0.0.1 on port 5000 is standard
    app.run(debug=True, port=5000)
