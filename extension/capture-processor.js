class Capture extends AudioWorkletProcessor{
  constructor(){super();this.total=0;this.next=0;this.buffer=new Float32Array(1600);this.at=0;this.energy=0;this.count=0;this.lastReport=0;}
  process(inputs){const c=inputs[0];if(!c?.length)return true;const n=c[0].length;
    // Stateful sample-rate conversion. Box averaging limits high-frequency
    // aliasing; preserve phase across blocks (44.1k/48k -> 16k).
    for(let i=0;i<n;i++){let x=0;for(const a of c)x+=a[i]||0;x/=c.length;this.energy+=x*x;this.count++;
      this.sum=(this.sum||0)+x;this.num=(this.num||0)+1;this.total++;
      if(this.total>=this.next+sampleRate/16000){this.next+=sampleRate/16000;this.buffer[this.at++]=this.sum/this.num;this.sum=0;this.num=0;
        if(this.at===1600){const pcm=this.buffer;this.port.postMessage({type:'pcm',pcm},[pcm.buffer]);this.buffer=new Float32Array(1600);this.at=0;}
      }
    }
    if(currentFrame-this.lastReport>=sampleRate/2){this.port.postMessage({type:'tick',rms:Math.sqrt(this.energy/(this.count||1)),sampleRate,at:currentTime});this.energy=0;this.count=0;this.lastReport=currentFrame;}
    return true;
  }
}
registerProcessor('qf-capture',Capture);