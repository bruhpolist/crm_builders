#!/usr/bin/env python3
"""Create/start an isolated demo PostgreSQL cluster using an installed Postgres.app.
Never reads or modifies existing PostgreSQL clusters. Only .local/ and a missing .env.
"""
from pathlib import Path
import subprocess,os,secrets
root=Path(__file__).resolve().parent.parent
local=root/'.local';local.mkdir(exist_ok=True)
bin_dir=Path('/Applications/Postgres.app/Contents/Versions/latest/bin')
if not (bin_dir/'initdb').exists():raise SystemExit('Postgres.app not found. Use compose.yaml and .env.example instead.')
port='55432';cluster=local/'postgres';password_file=local/'database-password'
if not password_file.exists():
 password_file.write_text(secrets.token_urlsafe(32));password_file.chmod(0o600)
password=password_file.read_text().strip()
if not cluster.exists():
 if subprocess.run([str(bin_dir/'pg_isready'),'-h','127.0.0.1','-p',port],capture_output=True).returncode==0:raise SystemExit('Port 55432 is occupied; refusing to touch an existing server.')
 subprocess.run([str(bin_dir/'initdb'),'-D',str(cluster),'-U','crm_demo','--auth=scram-sha-256','--pwfile='+str(password_file),'--encoding=UTF8','--no-locale'],check=True,capture_output=True)
if subprocess.run([str(bin_dir/'pg_ctl'),'-D',str(cluster),'status'],capture_output=True).returncode!=0:
 subprocess.run([str(bin_dir/'pg_ctl'),'-D',str(cluster),'-l',str(local/'postgres.log'),'-o',f'-p {port} -h 127.0.0.1 -k {local}','start'],check=True)
env={**os.environ,'PGPASSWORD':password}
args=[str(bin_dir/'psql'),'-h','127.0.0.1','-p',port,'-U','crm_demo','-d','postgres','-Atc']
exists=subprocess.run([*args,"SELECT 1 FROM pg_database WHERE datname='crm_builders'"],env=env,check=True,capture_output=True,text=True).stdout.strip()
if exists!='1':subprocess.run([*args,'CREATE DATABASE crm_builders'],env=env,check=True,capture_output=True)
env_file=root/'.env'
if not env_file.exists():
 env_file.write_text(f'DATABASE_URL=postgresql://crm_demo:{password}@127.0.0.1:{port}/crm_builders\nAPI_PORT=3001\n');env_file.chmod(0o600)
print('Isolated demo PostgreSQL is running on 127.0.0.1:55432. Credentials were not printed.')
