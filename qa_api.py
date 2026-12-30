"""Run python qa_api.py in hosted. Uses only an isolated local SQLite database."""
import json
import subprocess
import unittest
import urllib.request
from urllib.error import HTTPError

class AccessTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        subprocess.run(['node', 'build.mjs'], check=True)
        cls.server = subprocess.Popen(['node','test.mjs','--preview'], stdout=subprocess.PIPE, text=True)
        cls.addClassCleanup(cls.server.terminate)
        for line in cls.server.stdout:
            if line.strip() == 'http://127.0.0.1:49171':
                return
        raise RuntimeError("Preview did not start")

    def api(self, path, data=None, cookie='', marker=True, expected=200, extra=None):
        headers={'Content-Type':'application/json','Cookie':cookie, **(extra or {})}
        if marker:
            headers['X-Darkfolio']='1'
        req=urllib.request.Request('http://127.0.0.1:49171/api/'+path,
            data=None if data is None else json.dumps(data).encode(),headers=headers)
        try:
            response=urllib.request.urlopen(req,timeout=4)
        except HTTPError as error:
            response=error
        with response:
            self.assertEqual(response.status,expected)
            return json.load(response),response.headers

    def login(self):
        _,headers=self.api('login',dict(username='demo_admin',password='a'*32),extra={'cf-connecting-ip':self._testMethodName})
        cookie=headers['Set-Cookie']
        for flag in ['Secure','HttpOnly','SameSite=Strict']:
            self.assertIn(flag,cookie)
        return cookie.split(';')[0]

    def test_draft_isolation(self):
        cookie=self.login()
        for key in ('tape','call','dog','night'):
            self.assertFalse(self.api('admin?id='+key,cookie=cookie)[0]['error'])
        book=self.api('story/dog')[0]
        book['title']='secret proof'
        data=self.api('admin',dict(id=None,rev=0,action='save',book=book),cookie=cookie)[0]
        key=data['id']
        self.api('admin?id='+key,expected=401)
        self.api('admin?id='+key,cookie=self.reader('reader7'),expected=403)
        self.api('story/'+key,expected=404)
        self.assertNotIn(key,self.api('books')[0])
        self.api('admin',dict(id=key,rev=0,action='publish'),cookie=cookie,expected=409)
        self.api('admin',dict(id=key,rev=1,action='publish'),cookie=cookie)
        self.assertEqual(self.api('story/'+key)[0]['title'],'secret proof')
        book['pages'][0][3]=''
        self.api('admin',dict(id=key,rev=2,action='save',book=book),cookie=cookie)
        self.api('admin',dict(id=key,rev=3,action='publish'),cookie=cookie,expected=400)
        self.assertTrue(self.api('story/'+key)[0]['pages'][0][3])

    def test_versions(self):
        cookie=self.login()
        def action(rev,action,**values):
            return self.api('admin',dict(id='call',rev=rev,action=action,**values),cookie=cookie)[0]
        b=self.api('story/call')[0]
        original=b['title']
        b['title']='new edition'
        action(0,'save',book=b)
        action(1,'publish')
        self.api('admin',dict(id='call',rev=2,action='history'),expected=401)
        self.api('admin',dict(id='call',rev=2,action='restore',kind='public',version=1),cookie=self.reader('reader8'),expected=403)
        self.assertEqual(action(2,'inspect',kind='public',version=1)['book']['title'],original)
        result=action(2,'restore',kind='public',version=1)
        self.assertEqual(result['book']['title'],original)
        self.assertEqual(self.api('story/call')[0]['title'],'new edition')
        self.api('admin',dict(id='call',rev=2,action='restore',kind='draft',version=1),cookie=cookie,expected=409)
        for i in range(52):
            b['title']=str(i)
            action(3+i,'save',book=b)
        history=action(55,'history')['versions']
        self.assertEqual(sum(r['kind']=='draft' for r in history),50)
        self.assertEqual(sum(r['kind']=='public' for r in history),1)

    def test_guest(self):
        self.assertIn('night',self.api('books')[0])
        self.api('favorites',expected=401)
        self.api('admin',extra={'Authorization':'Bearer test-only'},expected=401)

    def test_invalid_login(self):
        self.api('login',dict(username='demo_admin',password='b'*32),expected=401)
        self.api('login',dict(username='wrong',password='a'*32),expected=401)
        self.api('login',{},marker=False,expected=403)

    def test_reader_cannot_publish(self):
        cookie=self.reader('normal')
        self.api('admin',dict(id='night',live=False,role='admin'),cookie=cookie,expected=403)

    def reader(self, name):
        _,headers=self.api('register',dict(username=name,password='test-only-password'))
        return headers['Set-Cookie'].split(';')[0]

    def test_separate_favorites(self):
        a,b=self.reader('alice'),self.reader('bob')
        self.api('favorites',dict(id='night',save=True),cookie=a)
        self.assertEqual(self.api('favorites',cookie=a)[0]['ids'],['night'])
        self.assertEqual(self.api('favorites',cookie=b)[0]['ids'],[])
        self.api('favorites',dict(id='night',save=False),cookie=a)
        self.assertEqual(self.api('favorites',cookie=a)[0]['ids'],[])

    def test_session_revocation(self):
        cookie=self.login()
        self.api('admin',cookie=cookie)
        self.api('admin',dict(id='night',live=False),cookie=cookie,marker=False,expected=403)
        self.api('logout',{},cookie=cookie)
        self.api('admin',cookie=cookie,expected=401)

    def test_visibility(self):
        cookie=self.login()
        self.api('admin',dict(id='night',live=False),cookie=cookie)
        self.api('story/night',expected=404)
        self.assertNotIn('night',self.api('books')[0])
        self.api('admin',dict(id='night',live=True),cookie=cookie)
        self.api('story/night')

if __name__ == '__main__':
    unittest.main(verbosity=2)
