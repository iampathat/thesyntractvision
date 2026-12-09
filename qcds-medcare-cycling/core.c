/* © 2026 Patrik Sundblom. All Rights Reserved.
 * Reconstructed public numeric cycling kernel from cycling.js.
 * Not the proprietary QCDS inference engine.
 */
static double clamp(double x,double lo,double hi){return x<lo?lo:x>hi?hi:x;}
double qcds_chp(double ftp,double kg,int mode){
    if(!(kg>0))return 0;
    double adjustment=mode==2?3:mode==1?1:0;
    double x=clamp(54-(ftp/kg-0.6)*12+adjustment,0,54);
    return (int)(x*10+0.5)/10.0;
}
int qcds_course_index(double distance,double climb,double drop,int mode,int valid){
    double k=mode==3?0.8:mode==2?1.35:mode==1?1.15:1;
    double score=(distance*0.65+(valid?(mode==3?drop:climb)/20:0))*k;
    return (int)(clamp(score,1,100)+0.5);
}
double qcds_grade_percent(double delta,double meters){
    return meters>=5?clamp(delta/meters*100,-20,20):-1000;
}
double qcds_power_filter(double previous,double current,double alpha){
    return previous*(1-alpha)+(current<0?0:current)*alpha;
}
