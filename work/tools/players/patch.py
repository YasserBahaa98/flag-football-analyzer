s=open('detect.py').read()
s=s.replace("c=cv2.resize(im[y0:y0+h,x0:x0+w],(size,size),interpolation=cv2.INTER_AREA if size<max(w,h) else cv2.INTER_LINEAR)","H,W2=(size,size) if isinstance(size,int) else size; c=cv2.resize(im[y0:y0+h,x0:x0+w],(W2,H),interpolation=cv2.INTER_AREA if W2<w else cv2.INTER_LINEAR)")
s=s.replace("small_three=(SM,512,THREE,1,1))","small_three=(SM,512,THREE,1,1),\n small_wide=(SM,(704,1280),WHOLE,1,1),medium_wide=(mo('rfm'),(704,1280),WHOLE,1,1),small_wide2=(SM,(1024,1792),WHOLE,1,1),small_halves704=(SM,704,HALVES,1,1))")
open('detect.py','w').write(s)
