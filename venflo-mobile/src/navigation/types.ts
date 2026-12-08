import type { NavigatorScreenParams } from '@react-navigation/native';

export type AuthStackParamList = {
  Landing: undefined;
  Login: { registeredEmail?: string } | undefined;
  Register: undefined;
};

export type ProjectStackParamList = {
  ProjectList: undefined;
  FloorPlanViewer: { projectId: number; captures?: string[] };
  ComplianceReport: { projectId: number };
  Simulation: { projectId: number };
  FlowAnalytics: { projectId: number };
  ShareProject: { projectId: number };
  Reports: { projectId: number };
};

export type SettingsStackParamList = {
  SettingsHome: undefined;
  Profile: undefined;
  Preferences: undefined;
  BillingOverview: undefined;
  BillingCheckout: undefined;
};

export type RegulationsStackParamList = {
  RegulationsHome: { focusRuleId?: number } | undefined;
  FireCodeArticle: { articleId: number; projectId?: number };
};

export type AppTabParamList = {
  HomeTab: undefined;
  ProjectsTab: NavigatorScreenParams<ProjectStackParamList>;
  CaptureTab: undefined;
  RegulationsTab: NavigatorScreenParams<RegulationsStackParamList> | undefined;
  NotificationsTab: undefined;
};

export type RootStackParamList = {
  Auth: NavigatorScreenParams<AuthStackParamList>;
  App: NavigatorScreenParams<AppTabParamList>;
  Settings: undefined;
  ShareViewer: { token: string };
};

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace ReactNavigation {
    interface RootParamList extends RootStackParamList {}
  }
}
