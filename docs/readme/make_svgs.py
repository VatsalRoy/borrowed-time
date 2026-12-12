"""Draws the README illustrations in the app's navy palette (no screenshots).

  python docs/readme/make_svgs.py

Writes hero, kpis, policy, scorecard, architecture and wordmark .svg next to this file.
Numbers come from docs/RESULTS.md; edit them here and run again.
"""
import math
import random
from pathlib import Path

OUT = Path(__file__).resolve().parent
NIGHT,NAVY,STEEL,TEAL,PAPER='#0a1128','#001f54','#034078','#1282a2','#fefcfb'
ACC='#3fb3d4'; MUTED='#a9adb9'; WARN='#f2b84b'; BAD='#e8673a'
SANS="Geist, 'Segoe UI', Inter, -apple-system, BlinkMacSystemFont, Helvetica, Arial, sans-serif"
MONO="'Geist Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace"
STYLE=f"""<style>
  .sans{{font-family:{SANS}}} .mono{{font-family:{MONO}}}
  @keyframes spin{{to{{transform:rotate(360deg)}}}}
  @keyframes flow{{from{{stroke-dashoffset:0}}to{{stroke-dashoffset:-1000}}}}
  @keyframes pulse{{0%,100%{{opacity:.35}}50%{{opacity:1}}}}
  .fan{{transform-box:fill-box;transform-origin:center;animation:spin 6s linear infinite}}
  .ray{{animation:flow 9s linear infinite}}
  .pulse{{animation:pulse 2.4s ease-in-out infinite}}
  @media (prefers-reduced-motion:reduce){{.fan,.ray,.pulse{{animation:none}}}}
</style>"""
def svg(w,h,body,title):
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" width="{w}" height="{h}" role="img" aria-label="{title}">\n<title>{title}</title>\n{STYLE}\n{body}\n</svg>\n'
def frame(w,h,extra=''):
    return f'<rect width="{w}" height="{h}" rx="20" fill="{NIGHT}"/>{extra}<rect x=".5" y=".5" width="{w-1}" height="{h-1}" rx="19.5" fill="none" stroke="{STEEL}" stroke-opacity=".7"/>'

def turbine(cx,cy,r,uid):
    blades=[]
    for i in range(22):
        blades.append(f'<use href="#{uid}b" transform="rotate({360/22*i:.2f})"/>')
    s=r/256
    return f'''<defs>
<linearGradient id="{uid}lip" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f4f7fb"/><stop offset=".22" stop-color="#9aa7b8"/><stop offset=".48" stop-color="#e6ebf2"/><stop offset=".7" stop-color="#5d6b7e"/><stop offset="1" stop-color="#c9d1dc"/></linearGradient>
<radialGradient id="{uid}case"><stop offset=".55" stop-color="#0b1530"/><stop offset=".92" stop-color="#021133"/><stop offset="1" stop-color="#000814"/></radialGradient>
<linearGradient id="{uid}blade" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#fbfcfe"/><stop offset=".35" stop-color="#c3ccd8"/><stop offset=".7" stop-color="#7d8a9c"/><stop offset="1" stop-color="#4a5669"/></linearGradient>
<radialGradient id="{uid}spin" cx="36%" cy="30%" r="80%"><stop offset="0" stop-color="#fff"/><stop offset=".35" stop-color="#d5dce6"/><stop offset=".75" stop-color="#6c7a8e"/><stop offset="1" stop-color="#2b3648"/></radialGradient>
<path id="{uid}b" d="M-12,-64 C-36,-120 -46,-170 -31,-216 L19,-216 C15,-170 7,-120 12,-64 Z" fill="url(#{uid}blade)" stroke="{NIGHT}" stroke-opacity=".55"/>
</defs>
<g transform="translate({cx} {cy}) scale({s:.4f})">
<circle r="256" fill="url(#{uid}lip)"/><circle r="238" fill="none" stroke="#fff" stroke-opacity=".25"/><circle r="230" fill="url(#{uid}case)"/>
<g class="fan">{''.join(blades)}<circle r="70" fill="{NIGHT}" opacity=".5"/><circle r="64" fill="url(#{uid}spin)"/><circle r="7" fill="{NIGHT}" opacity=".6"/></g>
<path d="M-196,-88 A208,208 0 0 1 -72,-212" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round" opacity=".5"/>
</g>'''

# ---------------- hero ----------------
W,H=1280,500; cx,cy=990,250
rays=[]
random.seed(7)
for i in range(64):
    a=2*math.pi*i/64+random.uniform(-.03,.03)
    x2,y2=cx+math.cos(a)*1400,cy+math.sin(a)*1400
    x1,y1=cx+math.cos(a)*150,cy+math.sin(a)*150
    rays.append(f'<line x1="{x1:.0f}" y1="{y1:.0f}" x2="{x2:.0f}" y2="{y2:.0f}" stroke="{STEEL}" stroke-opacity=".55" stroke-width="1.2"/>')
    if i%3==0:
        d=random.randint(14,40); gap=random.randint(120,260)
        rays.append(f'<line class="ray" x1="{x2:.0f}" y1="{y2:.0f}" x2="{x1:.0f}" y2="{y1:.0f}" stroke="{TEAL}" stroke-width="2" stroke-linecap="round" stroke-dasharray="{d} {gap}" style="animation-delay:-{random.uniform(0,9):.1f}s"/>')
hero=f'''<defs><clipPath id="hc"><rect width="{W}" height="{H}" rx="20"/></clipPath>
<radialGradient id="glow" cx="{cx/W:.3f}" cy=".5" r=".55"><stop offset="0" stop-color="{NAVY}"/><stop offset="1" stop-color="{NIGHT}" stop-opacity="0"/></radialGradient>
<linearGradient id="fadeL" x1="0" x2="1"><stop offset="0" stop-color="{NIGHT}" stop-opacity=".96"/><stop offset=".45" stop-color="{NIGHT}" stop-opacity=".6"/><stop offset=".62" stop-color="{NIGHT}" stop-opacity="0"/></linearGradient></defs>
<g clip-path="url(#hc)"><rect width="{W}" height="{H}" fill="{NIGHT}"/><rect width="{W}" height="{H}" fill="url(#glow)"/>{''.join(rays)}
<rect width="{W}" height="{H}" fill="url(#fadeL)"/>
<circle cx="{cx}" cy="{cy}" r="196" fill="{NIGHT}" opacity=".9"/>
{turbine(cx,cy,190,'h')}
<g transform="translate({cx-150} {cy+178})"><rect width="300" height="40" rx="9" fill="{NAVY}" fill-opacity=".92" stroke="{STEEL}"/>
<text x="16" y="25" class="sans" font-size="14" font-weight="600" fill="{PAPER}">ENG-209</text>
<text x="90" y="25" class="mono" font-size="13" fill="{MUTED}">46 left · 80%: 24–66</text>
<circle cx="276" cy="20" r="5" fill="{WARN}" class="pulse"/></g>
</g>
<g transform="translate(64 0)">
<line x1="0" y1="118" x2="22" y2="118" stroke="{ACC}"/><text x="32" y="123" class="sans" font-size="15" font-weight="600" fill="{ACC}">Predictive maintenance · NASA jet-engine data</text>
<text class="sans" font-size="60" font-weight="600" fill="{PAPER}" letter-spacing="-1.8"><tspan x="0" y="198">Forecast every</tspan><tspan x="0" y="268">machine’s final week.</tspan></text>
<text class="sans" font-size="20" fill="{MUTED}"><tspan x="0" y="320">Borrowed Time estimates how many flights each engine has left,</tspan><tspan x="0" y="347">states how sure it is, and tells the planner which week to send</tspan><tspan x="0" y="374">a crew: after the wear shows, before the breakdown.</tspan></text>
<g transform="translate(0 412)"><rect width="4" height="34" rx="2" fill="{TEAL}"/><text x="18" y="14" class="mono" font-size="14" fill="{PAPER}">NASA C-MAPSS FD004 · 249 engines · 5-fold cross-fitting</text><text x="18" y="34" class="mono" font-size="14" fill="{MUTED}">RUL ranges · cost-tuned alerts · FastAPI + ONNX · React</text></g></g>
<rect x=".5" y=".5" width="{W-1}" height="{H-1}" rx="19.5" fill="none" stroke="{STEEL}" stroke-opacity=".7"/>'''
(OUT / 'hero.svg').write_text(encoding='utf-8', data=svg(W,H,hero,'Borrowed Time: forecast every machine’s final week'))

# ---------------- KPI strip ----------------
W,H=1280,170
k=[('44%','cheaper than the best fixed schedule','90% confidence: 42–46%'),('1 / 249','engines broke down in service','same as the schedule'),('2.4%','of parts replaced too early','down from 75% on a schedule'),('4.4 ms','per reading, five models','216 readings a second')]
cells=''
cw=(W-64)/4
for i,(v,l,n) in enumerate(k):
    x=32+i*cw
    if i: cells+=f'<line x1="{x:.0f}" y1="36" x2="{x:.0f}" y2="{H-36}" stroke="{STEEL}" stroke-opacity=".8"/>'
    tx=x+(28 if i else 20)
    cells+=f'<text x="{tx:.0f}" y="84" class="mono" font-size="44" font-weight="500" fill="{ACC if i==0 else PAPER}" letter-spacing="-1">{v}</text>'
    cells+=f'<text x="{tx:.0f}" y="114" class="sans" font-size="15" font-weight="600" fill="{PAPER}">{l}</text>'
    cells+=f'<text x="{tx:.0f}" y="136" class="sans" font-size="13" fill="{MUTED}">{n}</text>'
(OUT / 'kpis.svg').write_text(encoding='utf-8', data=svg(W,H,frame(W,H)+cells,'Key results: 44% cheaper, 1 of 249 breakdowns, 2.4% replaced early, 4.4 ms per reading'))

# ---------------- policy cost ----------------
W,H=1280,450
rows=[('Wait until it breaks','All 249 engines fail in service',1016,BAD,False),('Replace on a schedule','Best fixed interval · 75% of parts go early',164,WARN,False),('Borrowed Time','Replace when the model says so',91,TEAL,True),('Perfect hindsight','Knows every failure in advance: the floor',82,STEEL,False)]
b=frame(W,H)
b+=f'<text x="48" y="64" class="sans" font-size="15" font-weight="600" fill="{ACC}">Results</text>'
b+=f'<text x="48" y="98" class="sans" font-size="28" font-weight="600" fill="{PAPER}" letter-spacing="-.6">The same 249 engines, run four ways.</text>'
b+=f'<text x="48" y="126" class="sans" font-size="15" fill="{MUTED}">Cost per 1,000 flights · $20k per planned repair, $250k per breakdown · each engine judged by a model that never saw it</text>'
x0,x1=420,1100; y=166
for name,how,c,col,star in rows:
    if star: b+=f'<rect x="32" y="{y-14}" width="{W-64}" height="62" rx="10" fill="{TEAL}" fill-opacity=".14" stroke="{TEAL}" stroke-opacity=".5"/>'
    b+=f'<text x="48" y="{y+12}" class="sans" font-size="17" font-weight="600" fill="{PAPER}">{name}</text>'
    if star: b+=f'<rect x="{48+len(name)*9.6+10:.0f}" y="{y-3}" width="70" height="20" rx="5" fill="{TEAL}"/><text x="{48+len(name)*9.6+45:.0f}" y="{y+11}" text-anchor="middle" class="sans" font-size="11" font-weight="600" fill="{PAPER}">THIS APP</text>'
    b+=f'<text x="48" y="{y+33}" class="sans" font-size="13" fill="{MUTED}">{how}</text>'
    w=max(6,(c/1016)*(x1-x0))
    b+=f'<rect x="{x0}" y="{y+4}" width="{x1-x0}" height="22" rx="4" fill="{NAVY}"/><rect x="{x0}" y="{y+4}" width="{w:.0f}" height="22" rx="4" fill="{col}"/>'
    b+=f'<text x="{W-48}" y="{y+22}" text-anchor="end" class="mono" font-size="20" font-weight="500" fill="{PAPER}">${c:,}k</text>'
    y+=62
b+=f'<text x="48" y="{H-28}" class="sans" font-size="13" fill="{MUTED}">44% cheaper than the best fixed schedule (90% confidence 42–46%), with the same number of breakdowns. Prices illustrative.</text>'
(OUT / 'policy.svg').write_text(encoding='utf-8', data=svg(W,H,b,'Cost per 1,000 flights: run to failure $1,016k, best fixed schedule $164k, Borrowed Time $91k, perfect hindsight $82k'))

# ---------------- scorecard ----------------
claims=[('Cost','Cheaper than the best fixed schedule.','44%','',[('This model',91,'$91k',1),('Best fixed schedule',164,'$164k',0)],180,None),
('Honest ranges','When it says 80% sure, it is.','81%','',[('Calibrated per stage of life',81,'81%',1),('One global correction',65,'65%',0)],100,80),
('Accuracy','Beats a strong baseline.','3,407','NASA score',[('5-model network',3407,'3,407',1),('Gradient boosting',4262,'4,262',0)],4800,None),
('Breakdowns','Almost no surprise failures.','1 / 249','',[('Replaced early, this model',2.4,'2.4%',1),('Replaced early, schedule',75,'75%',0)],100,None),
('Speed','Answers in milliseconds.','4.4 ms','',[('Typical (p50)',4.4,'4.4 ms',1),('Slowest 5% (p95)',5.7,'5.7 ms',0)],8,None),
('Self-monitoring','Notices a broken sensor.','5 / 5','faults caught',[('False alarms, 50 engines',0,'0%',1),('False alarms, 20 engines',5,'5%',0)],20,None)]
W,H=1280,700
b=frame(W,H)
b+=f'<text x="48" y="64" class="sans" font-size="15" font-weight="600" fill="{ACC}">Proof</text><text x="48" y="98" class="sans" font-size="28" font-weight="600" fill="{PAPER}" letter-spacing="-.6">Six claims. Six measurements.</text>'
b+=f'<text x="48" y="126" class="sans" font-size="15" fill="{MUTED}">Measured on engines the model never saw. The teal bar is this project.</text>'
cw,ch,gx,gy=(W-96-32)/3,250,16,16
for i,(tag,cl,big,unit,bars,mx,tick) in enumerate(claims):
    x=48+(i%3)*(cw+gx); y=156+(i//3)*(ch+gy)
    b+=f'<rect x="{x:.0f}" y="{y}" width="{cw:.0f}" height="{ch}" rx="14" fill="{NAVY}" fill-opacity=".55" stroke="{STEEL}"/>'
    b+=f'<text x="{x+22:.0f}" y="{y+34}" class="sans" font-size="13" font-weight="600" fill="{ACC}">{tag}</text>'
    b+=f'<circle cx="{x+cw-30:.0f}" cy="{y+29}" r="9" fill="{TEAL}" fill-opacity=".35" stroke="{TEAL}"/><path d="M{x+cw-34.5:.1f} {y+29.4} l3 3 l6 -6.4" fill="none" stroke="{PAPER}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>'
    b+=f'<text x="{x+22:.0f}" y="{y+62}" class="sans" font-size="18" font-weight="700" fill="{PAPER}">{cl}</text>'
    b+=f'<text x="{x+22:.0f}" y="{y+112}" class="mono" font-size="40" font-weight="500" fill="{PAPER}" letter-spacing="-1">{big}</text>'
    if unit: b+=f'<text x="{x+22+len(big)*24+8:.0f}" y="{y+110}" class="sans" font-size="13" fill="{MUTED}">{unit}</text>'
    by=y+146
    for (lab,v,shown,ours) in bars:
        bw=cw-44-70
        b+=f'<text x="{x+22:.0f}" y="{by}" class="sans" font-size="12" fill="{PAPER if ours else MUTED}" font-weight="{600 if ours else 400}">{lab}</text>'
        b+=f'<rect x="{x+22:.0f}" y="{by+8}" width="{bw:.0f}" height="8" rx="4" fill="{NIGHT}"/><rect x="{x+22:.0f}" y="{by+8}" width="{max(5,v/mx*bw):.0f}" height="8" rx="4" fill="{TEAL if ours else "#3d5f86"}"/>'
        if tick: b+=f'<rect x="{x+22+tick/mx*bw-1:.0f}" y="{by+4}" width="2" height="16" rx="1" fill="{PAPER}"/>'
        b+=f'<text x="{x+cw-22:.0f}" y="{by+16}" text-anchor="end" class="mono" font-size="13" fill="{PAPER if ours else MUTED}">{shown}</text>'
        by+=40
(OUT / 'scorecard.svg').write_text(encoding='utf-8', data=svg(W,H,b,'Scorecard: six claims and their measurements'))

# ---------------- architecture ----------------
W,H=1280,400
nodes=[('Sensors in','one reading per flight'),('Web API','FastAPI · keys · checks'),('5 models','ONNX Runtime'),('Honest range','Mondrian conformal'),('Alert rule','≤ 25 · 3 in a row'),('Screens','React · React Bits')]
b=frame(W,H)
b+=f'<text x="48" y="64" class="sans" font-size="15" font-weight="600" fill="{ACC}">Architecture</text><text x="48" y="98" class="sans" font-size="28" font-weight="600" fill="{PAPER}" letter-spacing="-.6">From sensor to screen in under 6 ms.</text>'
nw,nh=170,70; gap=(W-96-6*nw)/5; y=150
b+=f'<line x1="70" y1="{y+nh/2}" x2="{W-70}" y2="{y+nh/2}" stroke="{STEEL}" stroke-width="2"/>'
b+=f'<line class="ray" x1="70" y1="{y+nh/2}" x2="{W-70}" y2="{y+nh/2}" stroke="{TEAL}" stroke-width="4" stroke-linecap="round" stroke-dasharray="6 360" style="animation-duration:6s;animation-direction:reverse"/>'
for i,(t,s) in enumerate(nodes):
    x=48+i*(nw+gap); hi=i==2
    b+=f'<rect x="{x:.0f}" y="{y}" width="{nw}" height="{nh}" rx="10" fill="{TEAL if hi else NAVY}" stroke="{TEAL if hi else STEEL}"/>'
    b+=f'<text x="{x+16:.0f}" y="{y+30}" class="sans" font-size="16" font-weight="600" fill="{PAPER}">{t}</text><text x="{x+16:.0f}" y="{y+52}" class="sans" font-size="12" fill="{PAPER if hi else MUTED}">{s}</text>'
side=[(1,'Memory','SQLite event log','writes every event'),(2,'Watch itself','drift check per sensor · Prometheus metrics · coverage and error','reads models and ranges')]
for col,t,s,link in side:
    x=48+col*(nw+gap); sy=y+nh+70
    b+=f'<line x1="{x+nw/2:.0f}" y1="{y+nh}" x2="{x+nw/2:.0f}" y2="{sy}" stroke="{STEEL}" stroke-dasharray="4 4"/>'
    b+=f'<text x="{x+nw/2+8:.0f}" y="{y+nh+40}" class="sans" font-size="11" fill="{MUTED}">{link}</text>'
    w2=nw*2+gap if col==2 else nw
    b+=f'<rect x="{x:.0f}" y="{sy}" width="{w2:.0f}" height="62" rx="10" fill="{NIGHT}" stroke="{STEEL}" stroke-dasharray="5 4"/>'
    b+=f'<text x="{x+16:.0f}" y="{sy+27}" class="sans" font-size="15" font-weight="600" fill="{PAPER}">{t}</text><text x="{x+16:.0f}" y="{sy+47}" class="sans" font-size="12" fill="{MUTED}">{s}</text>'
b+=f'<text x="{W-48}" y="{H-36}" text-anchor="end" class="mono" font-size="13" fill="{MUTED}">4.4 ms p50 · 5.7 ms p95 · 216 req/s · 172 MB · no PyTorch in production</text>'
(OUT / 'architecture.svg').write_text(encoding='utf-8', data=svg(W,H,b,'Architecture: sensors, web API, five ONNX models, honest range, alert rule, screens; with an event log and drift monitoring alongside'))

# ---------------- footer wordmark ----------------
W,H=1280,190
b=f'''<defs><linearGradient id="wm" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="{PAPER}" stop-opacity=".85"/><stop offset="1" stop-color="{PAPER}" stop-opacity=".04"/></linearGradient></defs>
{frame(W,H)}<text x="640" y="150" text-anchor="middle" textLength="1180" lengthAdjust="spacing" class="sans" font-size="150" font-weight="700" fill="url(#wm)" letter-spacing="-4">BORROWED TIME</text>'''
(OUT / 'wordmark.svg').write_text(encoding='utf-8', data=svg(W,H,b,'Borrowed Time'))
print('Wrote', ', '.join(sorted(p.name for p in OUT.glob('*.svg'))))