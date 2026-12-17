package kr.dasan.field.field_survey
import android.hardware.*
import android.os.SystemClock
import android.content.Intent
import android.content.pm.PackageManager
import androidx.core.content.FileProvider
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel
import java.io.File
import kotlin.math.*

class MainActivity : FlutterActivity(), SensorEventListener {
    private val sensors by lazy { getSystemService(SENSOR_SERVICE) as SensorManager }
    private var reading:Double?=null
    private var stamp=0L
    override fun onAccuracyChanged(s:Sensor?, accuracy:Int) {}
    override fun onSensorChanged(e:SensorEvent){
        val r=FloatArray(9)
        SensorManager.getRotationMatrixFromVector(r,e.values)
        // Rear optical axis is device -Z in every display orientation.
        val east=-r[2].toDouble()
        val north=-r[5].toDouble()
        stamp=e.timestamp
        reading=if(hypot(east,north)<0.2 || e.accuracy<2 ||
            (e.values.size>=5 && e.values[4]>0.45f)) null
            else Math.toDegrees(atan2(east,north))
    }
    private var watching=false
    private fun start(){
        sensors.getDefaultSensor(Sensor.TYPE_ROTATION_VECTOR)?.let {
            sensors.registerListener(this,it,SensorManager.SENSOR_DELAY_UI)
        }
    }
    override fun onPause(){sensors.unregisterListener(this);reading=null;super.onPause()}
    override fun onResume(){super.onResume();if(watching) start()}
    @Suppress("DEPRECATION")
    override fun configureFlutterEngine(engine:FlutterEngine){
        super.configureFlutterEngine(engine)
        MethodChannel(engine.dartExecutor.binaryMessenger,"field/native").setMethodCallHandler { c,out ->
            try {
                when(c.method){
                    "start"->{watching=true;start();out.success(null)}
                    "stop"->{watching=false;sensors.unregisterListener(this);reading=null;out.success(null)}
                    "bearing"->{
                        val loc=c.arguments as List<*>
                        val d=GeomagneticField((loc[0] as Number).toFloat(),(loc[1] as Number).toFloat(),0f,System.currentTimeMillis()).declination
                        out.success(if(SystemClock.elapsedRealtimeNanos()-stamp>800000000L) null else reading?.let { (it+d+360).roundToInt()%360 })
                    }
                    "version"->out.success(packageManager.getPackageInfo(packageName,0).versionCode)
                    "install"->{
                        val file=File(cacheDir,"updates/field.apk")
                        val info=requireNotNull(packageManager.getPackageArchiveInfo(file.path,PackageManager.GET_SIGNATURES))
                        val self=packageManager.getPackageInfo(packageName,PackageManager.GET_SIGNATURES)
                        require(info.packageName==packageName && info.versionCode>self.versionCode &&
                            !self.signatures.isNullOrEmpty() && self.signatures.contentEquals(info.signatures))
                        val uri=FileProvider.getUriForFile(this,"$packageName.updates",file)
                        startActivity(Intent(Intent.ACTION_VIEW).setDataAndType(uri,"application/vnd.android.package-archive").addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION))
                        out.success(null)
                    }
                    else->out.notImplemented()
                }
            }catch(e:Exception){out.error("native","실행할 수 없습니다",null)}
        }
    }
}
