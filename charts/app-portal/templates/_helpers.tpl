{{- define "app-portal.fullname" -}}
{{- if contains .Chart.Name .Release.Name -}}
{{- .Release.Name | trunc 63 | trimSuffix "-" -}}
{{- else -}}
{{- printf "%s-%s" .Release.Name .Chart.Name | trunc 63 | trimSuffix "-" -}}
{{- end -}}
{{- end -}}

{{- define "app-portal.selectorLabels" -}}
app.kubernetes.io/name: {{ .Chart.Name }}
app.kubernetes.io/instance: {{ .Release.Name }}
{{- end -}}

{{- define "app-portal.labels" -}}
{{ include "app-portal.selectorLabels" . }}
app.kubernetes.io/version: {{ .Values.image.tag | quote }}
app.kubernetes.io/managed-by: {{ .Release.Service }}
helm.sh/chart: {{ printf "%s-%s" .Chart.Name .Chart.Version }}
{{- end -}}

{{/* Inhalt von apps.json, wie ihn das Frontend erwartet */}}
{{- define "app-portal.appsJson" -}}
{{- /* Alle Werte unter "portal" gehen ins Frontend, neue Felder brauchen hier keine Änderung */ -}}
{{- $cfg := merge (dict
      "version" (toString .Values.image.tag)
      "apps" .Values.apps) (deepCopy .Values.portal) -}}
{{- toPrettyJson $cfg -}}
{{- end -}}
