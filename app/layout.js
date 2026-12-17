import './style.css';
import { LangProvider } from './components/LangProvider';
import Nav from './components/Nav';

export const metadata = {
  title: 'ระบบจัดการและรายงานข้อมูล Sender Name — กสทช.',
  description: 'ระบบนำเข้า ตรวจสอบ และจัดทำรายงานข้อมูล Sender Name และ URL สำหรับส่งสำนักงาน กสทช.',
};

export default function Layout({ children }) {
  return (
    <html lang="th">
      <body>
        <LangProvider>
          <Nav />
          {children}
        </LangProvider>
      </body>
    </html>
  );
}
