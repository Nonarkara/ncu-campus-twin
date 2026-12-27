"""Apply reviewed pedestrian points to a pinned graph without altering its network."""
import gzip
import hashlib
import json
from pathlib import Path
import sys

BASE = '0ea97535493e3ef4b282b1ad2131e6ad2c56dabbfc636a6edb1c927681fb8239'

def build(source, evidence):
    if hashlib.sha256(source).hexdigest() != BASE:
        raise ValueError('Unexpected network edition')
    graph = json.loads(gzip.decompress(source))
    sites = json.loads(evidence)['sites']
    points = graph['destinations']
    # Keep named venues in preference to their duplicate entrance labels.
    parents = {p['node'] for p in points if p['id'].startswith('way/') and 'node' in p}
    points = [p for p in points if not (p['kind'] == 'entrance' and p.get('node') in parents)]
    ids = {p['id'] for p in points}
    for site in sites:
        if site['id'] in ids or graph['nodes'][site['node']] != site['coord']:
            raise ValueError('Duplicate ID or wrong network location')
        if len(site['approaches']) < 2:
            raise ValueError('Missing approach evidence')
        ids.add(site['id'])
        points.append({key: site[key] for key in ('id','node','coord','name','name_en','kind','districtCode')})
    graph['destinations'] = points
    graph['meta']['verifiedSitesSha256'] = hashlib.sha256(evidence).hexdigest()
    graph['meta']['sitePolicy'] = 'Mapped pedestrian locations, including trail junctions. Access conditions can change.'
    return gzip.compress(json.dumps(graph,ensure_ascii=False,separators=(',',':')).encode(),compresslevel=5,mtime=0)

if __name__ == '__main__':
    source, evidence, target = map(Path, sys.argv[1:4])
    data = build(source.read_bytes(), evidence.read_bytes())
    with target.open('xb') as f:
        f.write(data)
    print(hashlib.sha256(data).hexdigest())
