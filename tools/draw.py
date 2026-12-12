# 窓に出す5つの顔（ふだん・考え中・調べ中・話す口を開けた・話す口を閉じた）を SVG で描く。
# この mod のために新しく描いた絵で、元にした絵はない。絵とこのプログラムは CC0 1.0（LICENSE-ASSETS.md）。
# 使い方：このフォルダの上（mod のいちばん上）で  python3 tools/draw.py
#   assets/*.svg と hooks/pics.ts を作り直す。PNG（文字だけの画面用）の作り方は README を見る。
import sys, os, json
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SKIN = '#ffe4d2'; SKIN_LINE = '#d39a82'
HAIR = '#7b4a31'; HAIR_D = '#5c3420'; HAIR_L = '#a26a4c'
EYE = '#5b3322'; EYE_D = '#2e170d'
ACC = '#e8744f'   # 飾りの色（だいだい）
SHIRT = '#fbf8f4'; SHIRT_LINE = '#dccfc2'
LIP = '#a83c35'

def back_hair():
    return (f'<path fill="{HAIR_D}" d="M60 116 C54 56 94 30 128 30 C162 30 202 56 196 116 '
            f'L200 176 C192 188 174 190 164 180 L92 180 C82 190 64 188 56 176 Z"/>')

def body():
    return (f'<path fill="{SKIN}" stroke="{SKIN_LINE}" stroke-width="1.5" d="M114 150 L142 150 L144 190 L112 190 Z"/>'
            f'<path fill="{SHIRT}" stroke="{SHIRT_LINE}" stroke-width="2" d="M46 241 C50 206 82 186 112 184 L128 200 L144 184 C174 186 206 206 210 241 Z"/>'
            f'<path fill="{ACC}" d="M112 184 L128 200 L118 210 L104 190 Z"/><path fill="{ACC}" d="M144 184 L128 200 L138 210 L152 190 Z"/>'
            f'<path fill="{ACC}" d="M128 200 L116 218 L128 214 L140 218 Z"/>'
            f'<circle cx="128" cy="201" r="4.5" fill="#c95a38"/>')

def head():
    return f'<ellipse cx="128" cy="112" rx="58" ry="58" fill="{SKIN}" stroke="{SKIN_LINE}" stroke-width="1.5"/>'

def front_hair():
    # 前髪：上は丸く、下はやわらかいぎざぎざ
    tips = [(70,112),(86,98),(104,104),(122,96),(140,102),(158,96),(174,104),(188,112)]
    vals = [(78,84),(95,82),(113,80),(131,80),(149,80),(166,82),(181,86)]
    d = 'M62 120 C56 60 96 38 128 38 C160 38 200 60 194 120 L188 112'
    # 右から左へ
    seq = list(reversed(tips[:-1]))
    vrev = list(reversed(vals))
    for (tx,ty),(vx,vy) in zip(seq, vrev):
        d += f' Q{vx} {vy+6} {vx} {vy} Q{vx-2} {vy+10} {tx} {ty}'
    d += ' Z'
    side_l = f'M62 110 C58 140 60 168 70 186 C78 170 80 140 78 108 Z'
    side_r = f'M194 110 C198 140 196 168 186 186 C178 170 176 140 178 108 Z'
    shine = f'M92 58 C108 46 132 44 150 50 C132 50 110 54 96 64 Z'
    return (f'<path fill="{HAIR}" d="{d}"/><path fill="{HAIR}" d="{side_l}"/><path fill="{HAIR}" d="{side_r}"/>'
            f'<path fill="{HAIR_L}" opacity=".7" d="{shine}"/>')

def heart(x, y, s=1.0):
    return (f'<g transform="translate({x} {y}) scale({s}) rotate(-15)">'
            f'<path fill="{ACC}" stroke="#c95a38" stroke-width="1.5" d="M0 6 C-10 -4 -12 -12 -6 -15 C-2 -17 0 -13 0 -11 C0 -13 2 -17 6 -15 C12 -12 10 -4 0 6 Z"/>'
            f'<circle cx="-4" cy="-10" r="1.8" fill="#fff" opacity=".8"/></g>')

def eye(cx, cy, look=(0,0), big=1.0, happy=False):
    if happy:
        return f'<path d="M{cx-11} {cy+2} Q{cx} {cy-10} {cx+11} {cy+2}" fill="none" stroke="{EYE_D}" stroke-width="3.5" stroke-linecap="round"/>'
    lx, ly = look
    rx, ry = 10*big, 13*big
    s = f'<ellipse cx="{cx}" cy="{cy}" rx="{rx+1}" ry="{ry+1}" fill="#fff"/>'
    s += f'<ellipse cx="{cx+lx}" cy="{cy+ly+1}" rx="{rx-1}" ry="{ry-1}" fill="{EYE}"/>'
    s += f'<ellipse cx="{cx+lx}" cy="{cy+ly+3}" rx="{(rx-1)*0.55}" ry="{(ry-1)*0.6}" fill="{EYE_D}"/>'
    s += f'<circle cx="{cx+lx-3*big}" cy="{cy+ly-4*big}" r="{3.4*big}" fill="#fff"/>'
    s += f'<circle cx="{cx+lx+3*big}" cy="{cy+ly+5*big}" r="{1.6*big}" fill="#fff" opacity=".9"/>'
    s += f'<path d="M{cx-rx-3} {cy-ry+4} Q{cx} {cy-ry-6} {cx+rx+3} {cy-ry+4}" fill="none" stroke="{EYE_D}" stroke-width="3.2" stroke-linecap="round"/>'
    return s

def brows(dy_l=0, dy_r=0):
    return (f'<path d="M94 {97+dy_l} Q104 {92+dy_l} 114 {96+dy_l}" fill="none" stroke="{HAIR_D}" stroke-width="2.4" stroke-linecap="round"/>'
            f'<path d="M142 {95+dy_r} Q152 {91+dy_r} 162 {96+dy_r}" fill="none" stroke="{HAIR_D}" stroke-width="2.4" stroke-linecap="round"/>')

def cheeks():
    return ('<ellipse cx="90" cy="138" rx="9" ry="5" fill="#ff9e9e" opacity=".45"/>'
            '<ellipse cx="166" cy="138" rx="9" ry="5" fill="#ff9e9e" opacity=".45"/>'
            f'<path d="M127 128 q2 2 0 4" fill="none" stroke="{SKIN_LINE}" stroke-width="1.6" stroke-linecap="round"/>')

def mouth(kind):
    if kind == 'smile':
        return f'<path d="M117 145 Q128 155 139 145" fill="none" stroke="{LIP}" stroke-width="2.6" stroke-linecap="round"/>'
    if kind == 'open':
        return (f'<path d="M115 143 Q128 143 141 143 Q139 162 128 162 Q117 162 115 143 Z" fill="{LIP}" stroke="{LIP}" stroke-width="1.5" stroke-linejoin="round"/>'
                '<path d="M120 155 Q128 150 136 155 Q133 160 128 160 Q123 160 120 155 Z" fill="#ff8f8f"/>'
                '<path d="M117 144 L139 144 L138 147 L118 147 Z" fill="#fff"/>')
    if kind == 'o':
        return f'<ellipse cx="129" cy="149" rx="4.5" ry="5.5" fill="{LIP}"/>'
    if kind == 'hmm':
        return f'<path d="M119 149 q5 -4 10 0 t10 0" fill="none" stroke="{LIP}" stroke-width="2.4" stroke-linecap="round"/>'

def thought():
    return ('<g opacity=".95"><circle cx="210" cy="50" r="22" fill="#fff" stroke="#cfc6bd" stroke-width="2"/>'
            '<circle cx="184" cy="78" r="6" fill="#fff" stroke="#cfc6bd" stroke-width="2"/>'
            '<circle cx="176" cy="92" r="3.5" fill="#fff" stroke="#cfc6bd" stroke-width="2"/>'
            '<circle cx="200" cy="50" r="3.2" fill="#8a7f76"/><circle cx="210" cy="50" r="3.2" fill="#8a7f76"/><circle cx="220" cy="50" r="3.2" fill="#8a7f76"/></g>')

def chin_hand():
    # 右手をにぎってあごの下に。人さし指はななめにあごへ
    return (f'<path fill="{SHIRT}" stroke="{SHIRT_LINE}" stroke-width="2" d="M150 241 L156 200 C160 190 182 190 186 200 L190 241 Z"/>'
            f'<g transform="rotate(-38 150 168)"><rect x="128" y="162" width="30" height="11" rx="5.5" fill="{SKIN}" stroke="{SKIN_LINE}" stroke-width="1.6"/></g>'
            f'<path fill="{SKIN}" stroke="{SKIN_LINE}" stroke-width="1.6" d="M152 172 C152 162 166 158 174 164 C182 170 182 186 176 194 C168 202 154 200 152 190 Z"/>'
            f'<path d="M156 178 q8 -2 14 2 M156 186 q8 -1 14 2" fill="none" stroke="{SKIN_LINE}" stroke-width="1.3" stroke-linecap="round"/>')

def magnifier():
    lens = (f'<g><line x1="186" y1="146" x2="214" y2="214" stroke="#7a5a44" stroke-width="10" stroke-linecap="round"/>'
            f'<circle cx="160" cy="118" r="30" fill="#bfe3ff" fill-opacity=".35" stroke="#6b6f78" stroke-width="7"/>'
            f'<path d="M142 104 Q148 96 158 94" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" opacity=".8"/></g>')
    hand = (f'<path fill="{SHIRT}" stroke="{SHIRT_LINE}" stroke-width="2" d="M190 241 L196 214 C200 204 222 204 226 216 L230 241 Z"/>'
            f'<ellipse cx="212" cy="210" rx="13" ry="11" fill="{SKIN}" stroke="{SKIN_LINE}" stroke-width="1.6"/>')
    return lens + hand

def wave_hand():
    # 話すときの左手（ひらいた手）
    return (f'<path fill="{SHIRT}" stroke="{SHIRT_LINE}" stroke-width="2" d="M40 241 L48 206 C52 196 70 196 74 206 L78 241 Z"/>'
            f'<path fill="{SKIN}" stroke="{SKIN_LINE}" stroke-width="1.6" d="M48 206 C44 194 44 180 48 172 C50 168 55 168 56 172 L58 182 L58 166 C58 161 64 161 65 166 L66 182 L68 168 C69 163 75 164 75 169 L74 186 L78 180 C81 176 86 179 84 184 L76 204 C70 212 54 214 48 206 Z"/>')

def sparkles():
    return ('<path d="M46 74 l3 -9 l3 9 l9 3 l-9 3 l-3 9 l-3 -9 l-9 -3 Z" fill="#ffd36b"/>'
            '<path d="M214 120 l2 -6 l2 6 l6 2 l-6 2 l-2 6 l-2 -6 l-6 -2 Z" fill="#ffd36b"/>')

def svg(parts):
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 240">' + ''.join(parts) + '</svg>'

def base(eyes, br, m, extra_back=(), extra_front=()):
    return svg([back_hair(), body(), *extra_back, head(), cheeks(), *eyes, m, front_hair(), '<g opacity=".75">'+br+'</g>', heart(176, 66), *extra_front])

faces = {
  'idle': base([eye(104,118), eye(152,118)], brows(), mouth('smile')),
  'thinking': base([eye(104,118,look=(3,-4)), eye(152,118,look=(3,-4))], brows(-3, 0), mouth('hmm'), extra_front=[chin_hand(), thought()]),
  'searching': base([eye(104,118,look=(4,0)), eye(156,118,look=(2,0),big=1.25)], brows(0,-4), mouth('o'), extra_front=[magnifier()]),
  'talking': base([eye(104,118), eye(152,118)], brows(-2,-2), mouth('open'), extra_front=[wave_hand(), sparkles()]),
  'talking2': base([eye(104,118), eye(152,118)], brows(-2,-2), mouth('smile'), extra_front=[wave_hand(), sparkles()]),
}
os.makedirs(os.path.join(ROOT, 'assets'), exist_ok=True)
for k, v in faces.items():
    open(os.path.join(ROOT, 'assets', k + '.svg'), 'w').write(v)
    print('assets/' + k + '.svg', len(v), 'chars')
lines = ['// 窓に出す5つの顔の Svg（assets/*.svg と同じ。tools/draw.py で作った・CC0 1.0。絵を直すときは draw.py を直して作り直す）',
         'export const SVG: Record<string, string> = {']
for k, v in faces.items():
    lines.append(f'  {k}: {json.dumps(v, ensure_ascii=False)},')
lines.append('}')
open(os.path.join(ROOT, 'hooks', 'pics.ts'), 'w').write('\n'.join(lines) + '\n')
print('hooks/pics.ts')
