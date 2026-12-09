# frozen_string_literal: true

WidgetRouteEngine::Engine.routes.draw do
  get "/items/:id", to: "items#show", as: :item
end
