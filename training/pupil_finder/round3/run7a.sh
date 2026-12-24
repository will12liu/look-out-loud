. venv/bin/activate
w(){ head -c $(($2*49152)) data/$1/x.npy > /dev/null; }
w r6 40000; w r5 30000; w neg 57000; w tr9 25000; w r2 25000; w tr1 12000; w tr3 12000; w r1 12000; date
python mix/train_mix9.py x7a.pt 15 x4.pt data/r6:14 data/r5:8:30000 data/tr9:5:25000 data/tr1:3:12000 data/tr3:3:12000 data/r1:2:12000 data/r2:5:25000 data/neg:8
date
