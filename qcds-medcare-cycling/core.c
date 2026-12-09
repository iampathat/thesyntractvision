/* © 2026 Patrik Sundblom. All Rights Reserved.
 * Public numeric cycling kernel reconstructed from the existing WASM binary.
 * Not the proprietary QCDS inference engine.
 */
static double clamp(double x,double lo,double hi){return x<lo?lo:x>hi?hi:x;}
static int round_nonnegative(double x){return x==x?(int)(x+0.5):(-2147483647-1);}
double qcds_chp(double ftp,double kg,int mode){
    if(ftp<40||ftp>700||kg<35||kg>250)return -1;
    double adjustment=mode==2?3:mode==1?1:0;
    double x=clamp(54+(ftp/kg-0.6)*(-12)+adjustment,0,54);
    return round_nonnegative(x*10)/10.0;
}
int qcds_course_index(double distance,double climb,double drop,int mode,int valid){
    if(distance<=0||distance>10000)return -1;
    double k=mode==3?0.8:mode==2?1.35:mode==1?1.15:1;
    double elevation=mode==3?drop:climb;
    if(elevation<0)elevation=0;
    return round_nonnegative(clamp((distance*0.65+(valid?elevation/20:0))*k,1,100));
}
double qcds_grade_percent(double delta,double meters){
    return meters<5?-1000:clamp(delta/meters*100,-20,20);
}
double qcds_power_filter(double previous,double current,double alpha){
    alpha=clamp(alpha,0,1);
    return previous*(1-alpha)+(current<0?0:current)*alpha;
}
