import type { NavigatorScreenParams } from '@react-navigation/native';

export type AuthStackParamList = {
  Landing: undefined;
  Login: undefined;
  Register: undefined;
};

export type ProjectStackParamList = {
  ProjectList: undefined;
  FloorPlanViewer: { projectId: number };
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
};

export type RegulationsStackParamList = {
  RegulationsHome: { focusRuleId?: number } | undefined;
  FireCodeArticle: { articleId: number; projectId?: number };
};

export type AppTabParamList = {
  HomeTab: undefined;
  ProjectsTab: NavigatorScreenParams<ProjectStackParamList>;
  RegulationsTab: NavigatorScreenParams<RegulationsStackParamList> | undefined;
  NotificationsTab: undefined;
  SettingsTab: NavigatorScreenParams<SettingsStackParamList>;
};

export type RootStackParamList = {
  Auth: NavigatorScreenParams<AuthStackParamList>;
  App: NavigatorScreenParams<AppTabParamList>;
  ShareViewer: { token: string };
};

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace ReactNavigation {
    interface RootParamList extends RootStackParamList {}
  }
}
