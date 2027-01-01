"""The guns' sounds (public/audio/guns/<gun>_<n>.mp3, <gun>_far.mp3) from "The Free Firearm Sound Library" (CC0, opengameart.org/content/the-free-firearm-sound-library).
python -I tools/make_guns.py "<unpacked>/Prepared SFX Library" public/audio/guns      (needs ffmpeg and numpy; the library, 194 MB, is not in the repo)
Each shot: the near recording for the crack, the one from further off for body and tail, pressed together as a gun mix is: a real shot's
peak is 30 dB over the rest, which on loudspeakers is a click. There is no machine gun in the library: the LMG is the AK-47, with more weight."""
import sys, os, subprocess
import numpy as np
root, src = sys.argv[1:3]; SR = 44100
def load(f):
    r=subprocess.run(['ffmpeg','-v','error','-i',os.path.join(root,f),'-ac','1','-ar',str(SR),'-f','f32le','-'],capture_output=True).stdout;return np.frombuffer(r,np.float32).copy()
def onset(x,t): # the exact start of the shot near t
    a=int((t-.03)*SR);b=int((t+.03)*SR);s=np.abs(x[max(a,0):b]);k=int(np.argmax(s>.2*s.max()));return max(0,max(a,0)+k-int(.0015*SR))
def grab(f,t,dur):
    x=load(f);i=onset(x,t);y=x[i:i+int(dur*SR)].copy();y=np.pad(y,(0,int(dur*SR)-len(y)));return y/np.abs(y).max()
def filt(y,af):
    return np.frombuffer(subprocess.run(['ffmpeg','-v','error','-f','f32le','-ar',str(SR),'-ac','1','-i','-','-af',af,'-f','f32le','-'],input=y.astype(np.float32).tobytes(),capture_output=True,check=True).stdout,np.float32).copy()
def press(y,drive,amount): # a fast follower brings up what comes after the peak; then soft clipping
    h=64;n=len(y)//h+1;e=np.array([np.abs(y[k*h:(k+1)*h]).max() if k*h<len(y) else 0 for k in range(n)]);g=np.zeros(n);v=0
    for k in range(n): v=max(e[k],v*np.exp(-h/SR/.045));g[k]=v
    g=np.interp(np.arange(len(y)),np.arange(n)*h,g);return np.tanh(y/np.maximum(g,10**(-34/20))**amount*drive)
N={'ar':[('AR-15/D_32P.wav',.70),('AR-15/D_32P.wav',5.64)],'lmg':[('AK-47/C_28P.wav',t) for t in(.61,3.26,6.02,9.16)],'smg':[('Carl Gustav M45/G_31P.wav',t) for t in(.31,3.5,6.73)],'pistol':[('Walther PPQ/X_39P.wav',t) for t in(1.40,6.44,10.66)],'shotgun':[('Nova/O_21P.wav',.43),('Nova/O_21P.wav',3.46),('CD/H_21P.wav',.46),('CD/H_21P.wav',3.07)],'sniper':[('Tikka/W_29P.wav',.58),('Tikka/W_29P.wav',5.66)]}
F={'ar':[('AR-15/D_24P.wav',.55),('AR-15/D_24P.wav',3.91)],'lmg':[('AK-47/C_31P.wav',.34),('AK-47/C_31P.wav',4.41)],'smg':[('Carl Gustav M45/G_20P.wav',2.26),('Carl Gustav M45/G_20P.wav',5.26)],'pistol':[('Walther PPQ/X_31P.wav',1.08),('Walther PPQ/X_31P.wav',5.24)],'shotgun':[('Nova/O_17P.wav',.69),('Nova/O_17P.wav',3.70),('CD/H_16P.wav',.61),('CD/H_16P.wav',4.11)],'sniper':[('Tikka/W_24P.wav',.75),('Tikka/W_24P.wav',5.38)]}
#      length, far share, low shelf dB, drive, press
P={'ar':(.95,.9,5,1.5,.5),'lmg':(1.05,1.0,8,1.7,.55),'smg':(.75,.8,3,1.4,.5),'pistol':(.85,.8,2,1.4,.5),'shotgun':(1.6,1.0,8,1.7,.55),'sniper':(2.2,.9,6,1.5,.45)}
def write(y,name,kb):
    subprocess.run(['ffmpeg','-v','error','-y','-f','f32le','-ar',str(SR),'-ac','1','-i','-','-c:a','libmp3lame','-b:a',f'{kb}k',os.path.join(src,name+'.mp3')],input=y.astype(np.float32).tobytes(),check=True)
    e=lambda a,b:20*np.log10(np.sqrt((y[int(a*SR):int(b*SR)]**2).mean())+1e-9);Y=np.abs(np.fft.rfft(y[:int(.25*SR)]))**2;fr=np.fft.rfftfreq(int(.25*SR),1/SR);lo=10*np.log10(Y[fr<200].sum()/Y.sum())
    print(f"{name:10s} {len(y)/SR:.2f}s {os.path.getsize(os.path.join(src,name+'.mp3'))//1024:3d} KB rms 0-50 {e(0,.05):.0f} 50-150 {e(.05,.15):.0f} 150-400 {e(.15,.4):.0f} 400-700 {e(.4,.7):.0f}  below 200 Hz {lo:.0f} dB  centre {(Y*fr).sum()/Y.sum():.0f} Hz")
for g,l in N.items():
    d,share,low,drive,am=P[g]
    for k,(f,t) in enumerate(l):
        b=F[g][k%len(F[g])];y=grab(f,t,d)+share*grab(*b,d);y=filt(y,f'highpass=f=32,bass=g={low}:f=130:w=.8,treble=g=-2:f=7000');y/=np.abs(y).max();y=press(y,drive,am)
        n=int(.45*len(y));y[-n:]*=np.cos(np.linspace(0,np.pi/2,n))**2;y[:30]*=np.linspace(0,1,30);write(filt(y*.9/np.abs(y).max(),'lowpass=f=16000'),f'{g}_{k+1}',96)
    f,t=F[g][1];d=2.2 if g in('sniper','shotgun') else 1.7;y=press(filt(grab(f,t,d),'highpass=f=45,lowpass=f=3200,lowpass=f=5200'),1.5,.55);n=int(.6*len(y));y[-n:]*=np.cos(np.linspace(0,np.pi/2,n))**2;write(y*.9/np.abs(y).max(),g+'_far',64)
