import { Routes } from '@angular/router';
import { StudentDashboard } from './student-dashboard';
import { TeacherDashboard } from './teacher-dashboard';

export const routes: Routes = [
  { path: 'student', component: StudentDashboard },
  { path: 'teacher', component: TeacherDashboard },
  { path: '', pathMatch: 'full', redirectTo: 'student' },
  { path: '**', redirectTo: 'student' },
];
