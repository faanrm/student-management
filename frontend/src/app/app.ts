import { Component, OnDestroy, OnInit, PLATFORM_ID, computed, inject, signal } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { StudentService } from './services/student.service';
import { DbService } from './services/db.service';

export interface Student {
  id: string;
  first_name: string;
  last_name: string;
  email: string;
  major: string;
  synced: boolean;
}

@Component({
  imports: [FormsModule],
  selector: 'app-root',
  styleUrl: './app.css',
  templateUrl: './app.html',
})
export class App implements OnInit, OnDestroy {
  private readonly platformId = inject(PLATFORM_ID);
  private readonly studentService = inject(StudentService);
  private readonly db = inject(DbService);

  protected readonly isOnline = signal(true);
  protected readonly isDark = signal(false);
  protected readonly searchQuery = signal('');
  protected readonly students = signal<Student[]>([]);
  protected readonly outboxCount = signal(0);
  protected readonly unsyncedCount = computed(() => this.outboxCount());
  protected readonly canInstall = signal(false);

  protected readonly filteredStudents = computed(() => {
    const q = this.searchQuery().trim().toLowerCase();
    if (!q) return this.students();
    return this.students().filter(
      (s) =>
        s.first_name.toLowerCase().includes(q) ||
        s.last_name.toLowerCase().includes(q) ||
        s.email.toLowerCase().includes(q) ||
        (s.major ?? '').toLowerCase().includes(q)
    );
  });

  protected editingId = signal<string | null>(null);
  protected form = {
    first_name: '',
    last_name: '',
    email: '',
    major: '',
  };

  private deferredPrompt: any = null;

  private readonly onOnline = () => {
    this.isOnline.set(true);
    this.syncAll();
  };
  private readonly onOffline = () => this.isOnline.set(false);
  private readonly onBeforeInstallPrompt = (e: Event) => {
    e.preventDefault();
    this.deferredPrompt = e;
    this.canInstall.set(true);
  };
  private readonly onAppInstalled = () => {
    this.deferredPrompt = null;
    this.canInstall.set(false);
  };

  async ngOnInit(): Promise<void> {
    if (isPlatformBrowser(this.platformId)) {
      this.isOnline.set(navigator.onLine);
      this.isDark.set(localStorage.getItem('theme') === 'dark');

      window.addEventListener('online', this.onOnline);
      window.addEventListener('offline', this.onOffline);
      window.addEventListener('beforeinstallprompt', this.onBeforeInstallPrompt);
      window.addEventListener('appinstalled', this.onAppInstalled);

      await this.loadFromDexie();
      if (this.isOnline()) {
        await this.syncAll();
        await this.fetchFromServer();
      }
    }
  }

  ngOnDestroy(): void {
    if (isPlatformBrowser(this.platformId)) {
      window.removeEventListener('online', this.onOnline);
      window.removeEventListener('offline', this.onOffline);
      window.removeEventListener('beforeinstallprompt', this.onBeforeInstallPrompt);
      window.removeEventListener('appinstalled', this.onAppInstalled);
    }
  }

  protected toggleDarkMode(): void {
    const next = !this.isDark();
    this.isDark.set(next);
    if (isPlatformBrowser(this.platformId)) {
      localStorage.setItem('theme', next ? 'dark' : 'light');
    }
  }

  protected async installPwa(): Promise<void> {
    if (!this.deferredPrompt) return;
    this.deferredPrompt.prompt();
    await this.deferredPrompt.userChoice;
    this.deferredPrompt = null;
    this.canInstall.set(false);
  }

  private async loadFromDexie(): Promise<void> {
    const allStudents = await this.db.students.toArray();
    const pendingCount = await this.db.outbox.count();
    this.students.set(allStudents);
    this.outboxCount.set(pendingCount);
  }

  private async fetchFromServer(): Promise<void> {
    try {
      const remoteStudents = await firstValueFrom(this.studentService.getAll());
      const pendingItems = await this.db.outbox.toArray();
      const pendingIds = new Set(pendingItems.map((item) => item.studentId));

      for (const remote of remoteStudents) {
        if (!pendingIds.has(remote.id)) {
          await this.db.students.put({ ...remote, synced: true });
        }
      }
      await this.loadFromDexie();
    } catch (err) {
      console.error('Erreur chargement serveur:', err);
    }
  }

  protected async saveStudent(): Promise<void> {
    if (!this.form.first_name.trim() || !this.form.last_name.trim() || !this.form.email.trim()) {
      return;
    }

    const currentId = this.editingId();
    const action = currentId ? 'UPDATE' : 'CREATE';
    const targetStudent: Student = {
      id: currentId ?? crypto.randomUUID(),
      ...this.form,
      synced: false,
    };

    await this.db.students.put(targetStudent);
    await this.db.outbox.add({
      action,
      studentId: targetStudent.id,
      payload: targetStudent,
      createdAt: Date.now(),
    });

    await this.loadFromDexie();
    this.resetForm();

    if (this.isOnline()) {
      await this.syncAll();
    }
  }

  protected editStudent(student: Student): void {
    this.editingId.set(student.id);
    this.form = {
      first_name: student.first_name,
      last_name: student.last_name,
      email: student.email,
      major: student.major,
    };
  }

  protected async deleteStudent(id: string): Promise<void> {
    await this.db.students.delete(id);
    await this.db.outbox.add({
      action: 'DELETE',
      studentId: id,
      createdAt: Date.now(),
    });

    await this.loadFromDexie();
    if (this.editingId() === id) {
      this.resetForm();
    }

    if (this.isOnline()) {
      await this.syncAll();
    }
  }

  protected async syncAll(): Promise<void> {
    if (!this.isOnline()) return;

    const pending = await this.db.outbox.orderBy('createdAt').toArray();
    for (const item of pending) {
      try {
        if (item.action === 'CREATE' && item.payload) {
          await firstValueFrom(this.studentService.create(item.payload));
          await this.db.students.update(item.studentId, { synced: true });
        } else if (item.action === 'UPDATE' && item.payload) {
          await firstValueFrom(this.studentService.update(item.studentId, item.payload));
          await this.db.students.update(item.studentId, { synced: true });
        } else if (item.action === 'DELETE') {
          await firstValueFrom(this.studentService.delete(item.studentId));
        }

        if (item.id !== undefined) {
          await this.db.outbox.delete(item.id);
        }
      } catch (err) {
        console.error('Erreur sync item outbox:', item, err);
      }
    }

    await this.loadFromDexie();
  }

  protected resetForm(): void {
    this.editingId.set(null);
    this.form = { first_name: '', last_name: '', email: '', major: '' };
  }
}
