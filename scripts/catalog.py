import hashlib
import json
import re
import subprocess
import sys
import tempfile
from collections import defaultdict
from datetime import datetime
from pathlib import Path

import pdfplumber
import xlrd

ROOT = Path(__file__).resolve().parents[1]


def verify(term, root=ROOT):
    if not re.fullmatch('[a-z0-9]+(-[a-z0-9]+)*', term):
        raise ValueError("Invalid term")
    folder = root / "data" / term
    manifest = json.loads((folder / "manifest.json").read_text())
    if manifest["term"] != term:
        raise ValueError("Incorrect manifest term")
    for name in ["schedule.xls", "schedule.pdf", "requirements.pdf"]:
        if hashlib.sha256((folder / name).read_bytes()).hexdigest() != manifest["files"][name]["sha256"]:
            raise ValueError(f"{name} checksum mismatch")
    return folder, manifest["files"]["schedule.xls"]["timestamp"]


def clean(value):
    return " ".join(str(value if value is not None else "").split())


def tables(file, width):
    with pdfplumber.open(file) as pdf:
        for page in pdf.pages:
            for table in page.extract_tables():
                for row in table:
                    if len(row) != width:
                        raise ValueError(f"Malformed {file.name} p.{page.page_number} {row}")
                    yield page.page_number, list(map(clean, row))
            page.close()


def key(code):
    return ''.join(code.upper().split())


def rules(file):
    groups = defaultdict(list)
    school = heading = ""
    for page, row in tables(file, 12):
        if row[0] == "#":
            continue
        if row[0].isdigit():
            last = dict(page=page, context=f"{school} / {heading}", fields=row[5:])
            groups[key(row[1])].append(last)
        elif not row[0]:
            if any(row[1:5]):
                raise ValueError(f"Ambiguous continuation p.{page}")
            last["fields"] = [clean(a+" "+b) for a,b in zip(last["fields"], row[5:])]
            last["endPage"] = page
        elif re.fullmatch('[A-Za-z]{2,5}', row[0]) and row[0] != 'Law':
            school, heading = row[0], ""
        else:
            heading = row[0]
    return groups


def expand(row):
    for day in key(row[9]) or ['']:
        if day and day not in 'MTWRFSU':
            raise ValueError(f"Malformed weekday {row}")
        yield (key(row[2]), row[3], day, key(row[10]))


def minutes(time):
    dt = datetime.strptime(time, '%I:%M %p')
    return dt.hour * 60 + dt.minute


def date(s):
    return datetime.strptime(s, '%d-%b-%y').date().isoformat() if s else None


def extract(folder):
    sheet = xlrd.open_workbook(str(folder/'schedule.xls'), ignore_workbook_corruption=True).sheet_by_index(0)
    rows = [list(map(clean,sheet.row_values(i))) for i in range(3,sheet.nrows) if sheet.cell_value(i,1)=='UG']
    pdf = defaultdict(list)
    carried = 0
    for page,r in tables(folder/'schedule.pdf',15):
        if r[1]=='Level':
            continue
        if not any(r[:9]) and r[10]:
            r = previous[:9]+r[9:11]+previous[11:]
            if r[1]=='UG':
                carried += len(list(expand(r)))
        else:
            previous = r
        if r[1]=='UG':
            for k in expand(r):
                pdf[k].append((page,r))
    xls = {k for row in rows for k in expand(row)}
    print("PDF continuations",carried,"XLS only",xls-pdf.keys(),"PDF only",pdf.keys()-xls)
    if xls != pdf.keys() or not rows:
        raise ValueError('Schedule reconciliation failed')
    refs = rules(folder/'requirements.pdf')
    catalog = {}
    diff = defaultdict(list)
    for row in rows:
        code,section,title,us,ects,start,end,days,time,enr,cap,faculty,room = row[2:]
        id = key(code).split('/')[0]
        course = catalog.setdefault(id,dict(id=id,code=code,title=title,us=float(us),credits=float(ects),sections={}))
        if course['code'] != code:
            raise ValueError(f"Ambiguous course {code}")
        part = course['sections'].setdefault(section,dict(id=section,component=re.sub('^\\d+','',section),meetings=[]))
        online = time == 'Online/Distant'
        a,b = map(minutes,time.split('-')) if '-' in time else (None,None)
        if (start and end and date(start)>date(end)) or (a is not None and a>=b):
            raise ValueError(f"Malformed range {row}")
        for k in expand(row):
            for i in [0,4,5,6,7,8,11,12,13,14]:
                norm = lambda s: float(s) if i in (5,6,11,12) and s else key(s)
                if not any(norm(row[i])==norm(r[i]) for _,r in pdf[k]):
                    diff[sheet.cell_value(2,i)].append((k,pdf[k][0][0],row[i],pdf[k][0][1][i]))
            part['meetings'].append(dict(day=k[2],start=date(start),end=date(end),a=a,b=b,online=online,
                faculty=faculty,room=room,enrolled=float(enr) if enr else None,capacity=float(cap) if cap else None))
    print("Rows, labels, blank days, rule rows",len(rows),len(catalog),sum(not r[9] for r in rows),sum(map(len,refs.values())))
    for field,items in diff.items():
        print(field,len(items),items[:2])
    if diff: raise ValueError("Resolve schedule discrepancies before publication")
    if folder.name=='spring-2027':
        assert (len(rows),len(catalog),sum(not r[9] for r in rows),sum(map(len,refs.values())))==(1607,430,52,435)
        assert all(r[9] or r[10]=='Online/Distant' for r in rows)
    for course in catalog.values():
        course['sections']=list(course['sections'].values())
        matches=refs.pop(key(course['code']),[])
        if len(matches)!=1:
            print("Unmatched or ambiguous",course['code'],[r['page'] for r in matches])
        course['rules']=matches
    print("Reference only", {k:[r['page'] for r in v] for k,v in refs.items()})
    return list(catalog.values())


def publish(term, stamp, catalog, remote):
    version = hashlib.sha256(json.dumps([catalog,stamp]).encode()).hexdigest()
    def quote(s):
        return "'"+s.replace("'","''")+"'"
    lines=[]
    for course in catalog:
        details = course.copy()
        reference = details.pop('rules')
        values = [term,version,course['id'],json.dumps(details),json.dumps(reference)]
        lines.append("INSERT OR REPLACE INTO courses VALUES("+",".join(map(quote,values))+");")
    # The active pointer changes only after a complete, valid version exists.
    lines.append(f"""INSERT OR REPLACE INTO terms SELECT '{term}','{version}',{quote(stamp or 'Unknown')}
        WHERE (SELECT count(*) FROM courses WHERE term='{term}' AND version='{version}'
        AND json_valid(details) AND json_valid(rules))={len(catalog)};""")
    with tempfile.NamedTemporaryFile(mode='w',suffix='.sql') as f:
        f.write('\n'.join(lines))
        f.flush()
        subprocess.run(['node_modules/.bin/wrangler','d1','execute','sabaq-db','--remote' if remote else '--local','--yes','--file',f.name],
                       cwd=ROOT/'apps/api',check=True,stdout=subprocess.DEVNULL)
    print("Published",term,version)


if __name__=='__main__':
    folder, stamp = verify(sys.argv[-1])
    if '--verify' not in sys.argv:
        publish(folder.name, stamp, extract(folder), '--production' in sys.argv)
