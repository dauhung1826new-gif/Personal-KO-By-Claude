import ctypes as c,sys,time,os
P,S,I,D=c.c_void_p,c.c_char_p,c.c_int,c.c_double
def f(lib,name,out,*args):
 fn=getattr(lib,name);fn.restype=out;fn.argtypes=args;return fn
gtk=c.CDLL('libgtk-3.so.0')
wk=c.CDLL('libwebkit2gtk-4.1.so.0')
def g(n,t,*a):return f(gtk,'gtk_'+n,t,*a)
def w(n,t,*a):return f(wk,'webkit_web_view_'+n,t,*a)
g('init',None,P,P)(None,None)
move=g('main_iteration_do',I,I)
def spin(t=.05):
 end=time.monotonic()+t
 while time.monotonic()<end:
  move(0)
  time.sleep(.003)
class View:
 def __init__(self,url,width):
  self.win=g('window_new',P,I)(0)
  g('window_set_default_size',None,P,I,I)(self.win,width,880)
  self.context=f(wk,'webkit_web_context_new_ephemeral',P)()
  self.v=w('new_with_context',P,P)(self.context)
  g('container_add',None,P,P)(self.win,self.v)
  g('widget_show_all',None,P)(self.win)
  if width==375 and os.getenv("NOLOCK"):
   manager=w('get_user_content_manager',P,P)(self.v)
   src=b"Object.defineProperty(navigator,'locks',{value:undefined});Object.defineProperty(crypto,'randomUUID',{value:undefined});Object.defineProperty(crypto,'subtle',{value:undefined});"
   script=f(wk,'webkit_user_script_new',P,S,I,I,P,P)(src,0,0,None,None)
   f(wk,'webkit_user_content_manager_add_script',None,P,P)(manager,script)
  w('load_uri',None,P,S)(self.v,url.encode())
 def js(self,src):
  res=[]
  @c.CFUNCTYPE(None,P,P,P)
  def done(view,result,_):
   err=P()
   j=w('evaluate_javascript_finish',P,P,P,P)(view,result,c.byref(err))
   if not j:res.append('JS ERROR');return
   res.append(f(wk,'jsc_value_to_string',S,P)(j).decode())
  w('evaluate_javascript',None,P,S,c.c_long,S,S,P,P,P)(self.v,src.encode(),-1,None,None,None,done,None)
  while not res:spin(.012)
  return res[0]
