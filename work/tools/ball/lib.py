import cv2, numpy as np, os, math, json
W='/tmp/claude-0/s/484449096625/scratchpad/acc/work/ball/'
PLAYS={'d1':(27.52,35.0),'d2':(107.52,117.0),'d3':(193.52,202.5),'d4':(313.0,322.0),'d5':(477.0,486.0),'s1':(236.52,246.0)}
def nfr(p): return len(os.listdir(W+'fr/'+p))
def idx(p,t): return int(round((t-PLAYS[p][0])*25))
def tof(p,i): return round(PLAYS[p][0]+i/25,3)
def img(p,i): return cv2.imread(W+f'fr/{p}/{i+1:04d}.jpg')
